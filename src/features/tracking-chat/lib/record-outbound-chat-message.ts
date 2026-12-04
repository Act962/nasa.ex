import "server-only";
import { applyCompanyOpenedConversation } from "@/features/org-defaults/lib/attendance/state";
import prisma from "@/lib/prisma";
import { pusherServer } from "@/lib/pusher";
import { Prisma } from "@/generated/prisma/client";
import { LeadSource, MessageStatus } from "@/generated/prisma/enums";
import { waIdLookupVariants } from "@/features/tracking-chat/lib/providers/adapters/meta-cloud/normalize-phone";
import { recordLeadOrigin, type LeadOrigin } from "@/features/leads/lib/lead-origin/record-lead-origin";

// Grava no chat do tracking uma mensagem que o sistema enviou por fora da tela de conversa (campanha,
// aviso da régua de cobrança): acha ou cria o lead e a conversa do número e grava a mensagem `fromMe`
// com o id do provedor, para a equipe ver o que saiu e a resposta do cliente cair na mesma conversa.

export interface RecordOutboundChatMessageInput {
  readonly trackingId: string;
  /** Número para quem a mensagem saiu, só dígitos (com DDI). */
  readonly phone: string;
  readonly contactName: string | null;
  /** Id da mensagem no provedor (wamid na Meta, id da Uazapi): torna a gravação idempotente. */
  readonly externalMessageId: string;
  readonly body: string;
  readonly senderName: string;
  readonly metadata: Prisma.InputJsonValue;
  /**
   * Sem lead do número no tracking, cria um no primeiro status com esta origem. `null`: não cria e não
   * grava a mensagem.
   */
  readonly createLeadWithOrigin: LeadOrigin | null;
  /** Conversa finalizada volta a ficar aberta para a mensagem aparecer. Padrão: reabre. */
  readonly shouldReopenFinished?: boolean;
  /** Chamado assim que o lead é conhecido, antes de gravar a mensagem: o vínculo não se perde se a gravação falhar. */
  readonly onLeadResolved?: (leadId: string) => Promise<void>;
}

export type RecordOutboundChatMessageResult = { leadId: string; isRecorded: boolean } | null;

const leadSelect = {
  id: true,
  phone: true,
  statusFlow: true,
  conversation: { select: { id: true } },
} satisfies Prisma.LeadSelect;

const messageInclude = {
  quotedMessage: true,
  conversation: { include: { lead: true } },
} satisfies Prisma.MessageInclude;

function isUniqueViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
}

/** Também sem o 55: lead cadastrado à mão costuma ter só DDD + número. */
function phoneLookupVariants(phone: string): string[] {
  return waIdLookupVariants(phone).flatMap((variant) =>
    variant.startsWith("55") && variant.length >= 12 ? [variant, variant.slice(2)] : [variant],
  );
}

async function findLeadByPhone(trackingId: string, phone: string) {
  return prisma.lead.findFirst({
    where: { trackingId, phone: { in: phoneLookupVariants(phone) } },
    select: leadSelect,
  });
}

/**
 * Lead novo nasce no primeiro status, `ACTIVE` e sem automações de lead novo: ninguém pediu atendimento
 * ainda, e disparar workflows/rodízio para milhares de contatos de uma vez seria efeito colateral do envio
 * (spec 0052, D-2).
 */
async function createLeadFromOutbound(input: RecordOutboundChatMessageInput, leadOrigin: LeadOrigin) {
  const firstStatus = await prisma.status.findFirst({
    where: { trackingId: input.trackingId },
    select: { id: true },
    orderBy: { order: "asc" },
  });
  if (!firstStatus) return null;

  const topLead = await prisma.lead.findFirst({
    where: { statusId: firstStatus.id },
    select: { order: true },
    orderBy: { order: "asc" },
  });

  try {
    const createdLead = await prisma.lead.create({
      data: {
        name: input.contactName?.trim() || input.phone,
        phone: input.phone,
        trackingId: input.trackingId,
        statusId: firstStatus.id,
        source: LeadSource.WHATSAPP,
        order: topLead ? Number(topLead.order) - 1 : 0,
        statusFlow: "ACTIVE",
      },
      select: leadSelect,
    });
    await recordLeadOrigin(createdLead.id, { origin: leadOrigin, matchedBy: "entry", confidence: "certain" });
    return createdLead;
  } catch (error) {
    // Resposta do contato criou o lead no meio do caminho — usa o dele.
    if (isUniqueViolation(error)) return findLeadByPhone(input.trackingId, input.phone);
    throw error;
  }
}

async function resolveConversationId(
  trackingId: string,
  lead: { id: string; phone: string | null; conversation: { id: string } | null },
  phone: string,
): Promise<string | null> {
  if (lead.conversation) return lead.conversation.id;

  try {
    const conversation = await prisma.conversation.upsert({
      where: { leadId_trackingId: { leadId: lead.id, trackingId } },
      create: {
        trackingId,
        leadId: lead.id,
        remoteJid: `${lead.phone || phone}@s.whatsapp.net`,
        isActive: true,
      },
      update: {},
      select: { id: true },
    });
    return conversation.id;
  } catch (error) {
    // Já existe conversa com esse remoteJid presa a outro lead — não mexe.
    if (isUniqueViolation(error)) return null;
    throw error;
  }
}

export async function recordOutboundChatMessage(
  input: RecordOutboundChatMessageInput,
): Promise<RecordOutboundChatMessageResult> {
  const { trackingId } = input;

  const existingLead = await findLeadByPhone(trackingId, input.phone);
  const leadOrigin = input.createLeadWithOrigin;
  if (!existingLead && !leadOrigin) return null;
  const lead = existingLead ?? (leadOrigin ? await createLeadFromOutbound(input, leadOrigin) : null);
  if (!lead) {
    console.warn("[chat] mensagem enviada não espelhada: tracking sem status", { trackingId, metadata: input.metadata });
    return null;
  }
  await input.onLeadResolved?.(lead.id);

  const conversationId = await resolveConversationId(trackingId, lead, input.phone);
  if (!conversationId) {
    console.warn("[chat] mensagem enviada não espelhada: conversa em conflito", { trackingId, leadId: lead.id });
    return { leadId: lead.id, isRecorded: false };
  }

  const message = await prisma.message.upsert({
    where: { messageId: input.externalMessageId },
    update: {},
    create: {
      conversationId,
      messageId: input.externalMessageId,
      body: input.body,
      fromMe: true,
      status: MessageStatus.SENT,
      senderName: input.senderName,
      metadata: input.metadata,
    },
    include: messageInclude,
  });

  // Condicional: se o contato respondeu entre o upsert e aqui, a resposta já é a última mensagem e não pode
  // ser rebaixada pela enviada.
  await prisma.conversation.updateMany({
    where: {
      id: conversationId,
      OR: [{ lastMessageId: null }, { lastMessage: { is: { createdAt: { lte: message.createdAt } } } }],
    },
    data: { lastMessageId: message.id, lastMessageAt: message.createdAt },
  });

  // Conversa finalizada fica fora da lista padrão do chat, e o client só a reabre se já estiver no cache —
  // reabre aqui para a mensagem aparecer. Com o estado de atendimento (spec 0113), a empresa abrindo a
  // conversa deixa o lead em "Aguard." até o cliente responder; sem ele, segue como antes.
  const shouldReopen = lead.statusFlow === "FINISHED" && input.shouldReopenFinished !== false;
  const isOpenedByCompany = !existingLead || shouldReopen;
  const isHandledByAttendance = isOpenedByCompany && (await applyCompanyOpenedConversation({ leadId: lead.id }));
  if (!isHandledByAttendance && shouldReopen) {
    await prisma.lead.update({ where: { id: lead.id }, data: { statusFlow: "ACTIVE" } });
  }

  // Sem `conversation:new`: ele toca som no client, e um envio em massa viraria milhares de notificações.
  // O `message:new` do tracking já faz a lista buscar a conversa que ainda não conhece.
  try {
    await pusherServer.trigger(conversationId, "message:new", message);
    await pusherServer.trigger(trackingId, "message:new", message);
  } catch (error) {
    console.warn("[chat] mensagem enviada: pusher falhou", error);
  }

  return { leadId: lead.id, isRecorded: true };
}
