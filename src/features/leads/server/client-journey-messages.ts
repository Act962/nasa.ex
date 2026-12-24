import "server-only";
import prisma from "@/lib/prisma";
import { leadPhoneVariants } from "@/utils/format-phone";
import { trackLeadEvent } from "@/lib/lead-journey/track";
import { resolveOutboundProvider } from "@/features/tracking-chat/lib/providers";
import { sendLinkToLead } from "@/features/tracking-executions/lib/send-link-to-lead";
import { ensureLeadConversation, sendTemplateToLead, toWorkflowTemplateContent } from "@/features/tracking-executions/lib/send-template-to-lead";
import { isLeadWindowOpen, MessageSentButNotSavedError } from "@/features/tracking-executions/lib/workflow-outbound";
import {
  type ClientJourneyMessage,
  type ClientMessageVariables,
  hasClientMessage,
  parseStageItems,
  renderClientMessage,
} from "../lib/client-journey-template";

// Mensagem ao cliente quando um item do acompanhamento é concluído (spec 0193, RF-19 e RF-20).

export type ClientMessageOutcome = { status: "sent" } | { status: "skipped"; reason: string };

/**
 * Contato deste cliente no tracking escolhido (D-10). Cada lead tem uma conversa só, no próprio tracking, então
 * enviar por outro número usa o contato dele lá: o mesmo que nasceria se ele escrevesse para aquele número.
 */
async function findOrCreateSenderLead(lead: { id: string; name: string; phone: string }, trackingId: string): Promise<{ id: string; phone: string }> {
  const findExisting = () =>
    prisma.lead.findFirst({
      where: { trackingId, phone: { in: [lead.phone, ...leadPhoneVariants(lead.phone)] } },
      orderBy: { createdAt: "asc" },
      select: { id: true, phone: true },
    });
  const existing = await findExisting();
  if (existing) return { id: existing.id, phone: existing.phone ?? lead.phone };
  const status = await prisma.status.findFirst({ where: { trackingId }, orderBy: { order: "asc" }, select: { id: true } });
  if (!status) throw new Error("O tracking que envia não tem nenhuma coluna para receber o contato.");
  try {
    const created = await prisma.lead.create({ data: { name: lead.name, phone: lead.phone, trackingId, statusId: status.id }, select: { id: true } });
    return { id: created.id, phone: lead.phone };
  } catch (error) {
    // Outro envio (ou o próprio cliente escrevendo) criou o contato no meio do caminho.
    const raced = await findExisting();
    if (!raced) throw error;
    return { id: raced.id, phone: raced.phone ?? lead.phone };
  }
}

/** Texto com a janela aberta (ou número não oficial); modelo aprovado com ela fechada. Devolve o motivo se não der. */
async function sendJourneyMessage(params: {
  lead: { id: string; name: string; phone: string; trackingId: string };
  /** Tracking fixo da jornada; nulo = o da conversa do cliente. */
  senderTrackingId: string | null;
  message: ClientJourneyMessage;
  variables: ClientMessageVariables;
}): Promise<ClientMessageOutcome> {
  const { message, variables, senderTrackingId } = params;
  const conversation = await prisma.conversation.findUnique({ where: { leadId: params.lead.id }, select: { trackingId: true } });
  const ownTrackingId = conversation?.trackingId ?? params.lead.trackingId;
  const trackingId = senderTrackingId ?? ownTrackingId;
  const text = renderClientMessage(message.text, variables).trim();
  const template = toWorkflowTemplateContent(message.template, (parameter) => renderClientMessage(parameter, variables));

  // Falha aqui (sem número conectado) antes de criar contato no outro tracking.
  const resolved = await resolveOutboundProvider(trackingId);
  const lead = trackingId === ownTrackingId ? params.lead : await findOrCreateSenderLead(params.lead, trackingId);
  const isWindowOpen = await isLeadWindowOpen(resolved, { leadId: lead.id, trackingId });
  if (isWindowOpen && text) {
    await ensureLeadConversation(trackingId, { id: lead.id, phone: lead.phone });
    await sendLinkToLead({ leadId: lead.id, trackingId, body: text });
    return { status: "sent" };
  }
  if (!template) return { status: "skipped", reason: "Janela de 24h fechada e nenhum modelo da Meta escolhido." };
  await sendTemplateToLead({ leadId: lead.id, trackingId, template });
  return { status: "sent" };
}

/**
 * Chamar depois de gravar o item como feito. Nunca lança: a conclusão do item não depende do WhatsApp.
 * `null` = o item não tem mensagem, ou ela já saiu antes.
 */
export async function notifyClientJourneyItemDone(subActionId: string, actorId: string | null = null): Promise<ClientMessageOutcome | null> {
  try {
    const item = await prisma.subActions.findUnique({
      where: { id: subActionId },
      select: {
        title: true,
        templateItemId: true,
        group: { select: { name: true, stageColumnId: true } },
        action: {
          select: {
            workspaceId: true,
            workspace: { select: { isClientJourney: true, journeySenderTrackingId: true } },
            lead: { select: { id: true, name: true, phone: true, trackingId: true } },
          },
        },
      },
    });
    const lead = item?.action.lead;
    if (!item?.templateItemId || !item.group?.stageColumnId || !lead || !item.action.workspace.isClientJourney) return null;

    const stage = await prisma.workspaceColumn.findFirst({
      where: { id: item.group.stageColumnId, workspaceId: item.action.workspaceId },
      select: { id: true, checklistTemplate: true },
    });
    const message = stage && parseStageItems(stage).find((templateItem) => templateItem.id === item.templateItemId)?.message;
    if (!hasClientMessage(message)) return null;

    // Reserva antes de enviar: dois cliques (ou formulário e equipe juntos) mandam uma mensagem só (D-8).
    const { count } = await prisma.subActions.updateMany({
      where: { id: subActionId, isDone: true, clientNotifiedAt: null },
      data: { clientNotifiedAt: new Date() },
    });
    if (count === 0) return null;

    let outcome: ClientMessageOutcome;
    if (!lead.phone) {
      outcome = { status: "skipped", reason: "Cliente sem telefone." };
    } else {
      const variables = { nome: lead.name.trim().split(/\s+/)[0] ?? "", item: item.title, etapa: item.group.name };
      outcome = await sendJourneyMessage({ lead: { ...lead, phone: lead.phone }, senderTrackingId: item.action.workspace.journeySenderTrackingId, message, variables }).catch((error: unknown): ClientMessageOutcome => {
        // Já saiu: a reserva continua valendo, para o cliente não receber a segunda cópia.
        if (error instanceof MessageSentButNotSavedError) {
          console.error("[client-journey] mensagem enviada e não gravada", { subActionId, error });
          return { status: "sent" };
        }
        return { status: "skipped", reason: error instanceof Error ? error.message : "Erro desconhecido no envio." };
      });
    }
    if (outcome.status === "skipped") {
      await prisma.subActions.updateMany({ where: { id: subActionId }, data: { clientNotifiedAt: null } });
      await trackLeadEvent({
        leadId: lead.id,
        kind: "journey_message_skipped",
        actorId,
        metadata: { subActionId, title: item.title, detail: outcome.reason },
      });
    }
    return outcome;
  } catch (error) {
    console.error("[client-journey] falha na mensagem do item concluído", { subActionId, error });
    return { status: "skipped", reason: "Erro ao preparar a mensagem." };
  }
}
