// Ação "Lembrar a equipe" (spec 0039, RF-6): notificação para o responsável
// do lead ou para quem criou o gatilho. Não fala com o lead.
// No FlowAstro vira "Avisar a equipe" (spec 0156): membros e números digitados, WhatsApp pelo número do fluxo e resumo
// da IA.

import "server-only";
import prisma from "@/lib/prisma";
import { createNotification } from "@/features/admin/lib/notification-service";
import { dispatchAlert } from "@/features/alerts/lib/alert-engine";
import { loadMemberPhones } from "@/features/attendance-flows/server/entry-contact";
import { summarizeLeadConversation } from "@/features/ia/server/conversation-summary";
import { chargeStarsByAction } from "@/features/stars/lib/charge-by-action";
import { resolveOutboundProvider, type ResolvedOutboundProvider } from "@/features/tracking-chat/lib/providers";
import {
  assertTemplateSendable,
  loadTemplateQuickReplies,
  toTemplateButtonParameters,
  toWorkflowTemplateContent,
  type WorkflowTemplateContent,
} from "@/features/tracking-executions/lib/send-template-to-lead";
import { isPhoneWindowOpen } from "@/features/tracking-executions/lib/workflow-outbound";
import { hasNotifyRecipient, parseNotifyRecipients, parseNotifyTeamOptions, toNotifyPhone, type NotifyRecipients } from "../notify-team-recipients";
import type { NodeExecutionResult, NodeExecutor } from "../run-workflow";
import { interpolate, type WorkflowContext } from "../workflow-context";
import { createMessageFiller } from "./message-variables";

export const WORKFLOW_REMINDER_EVENT = "workflow.reminder";

const NOTICE_TYPE = "ATTENDANCE_FLOW_NOTICE";
const SUMMARY_UNAVAILABLE = "(resumo indisponível)";

function readString(record: Record<string, unknown> | undefined, key: string): string | null {
  const value = record?.[key];
  return typeof value === "string" && value.trim() ? value : null;
}

export const notifyTeamExecutor: NodeExecutor = async ({ nodeId, data, context, dryRun }) => {
  const recipients = parseNotifyRecipients(data);
  if (recipients) return notifyChosenRecipients({ nodeId, data, context, dryRun, recipients });

  const message = interpolate(context, readString(data, "message") ?? "").trim();
  if (!message) {
    return { output: { error: "message_missing" }, status: "FAILED", errorMessage: "Lembrete sem mensagem." };
  }

  const lead = context.lead as Record<string, unknown> | undefined;
  const ownerId = readString(data, "userId") ?? readString(context.trigger, "workflowOwnerId");
  const responsibleId = readString(lead, "responsibleId");
  const recipientId = data.target === "RESPONSIBLE" ? (responsibleId ?? ownerId) : (ownerId ?? responsibleId);
  if (!recipientId) {
    return { output: { error: "recipient_missing" }, status: "FAILED", errorMessage: "Ninguém para lembrar." };
  }
  if (dryRun) return { output: { recipientId, message }, status: "SUCCESS" };

  const trackingId = readString(lead, "trackingId");
  const organizationId =
    readString(context.trigger, "organizationId") ??
    (trackingId
      ? (await prisma.tracking.findUnique({ where: { id: trackingId }, select: { organizationId: true } }))?.organizationId ?? null
      : null);
  const leadName = readString(lead, "name");
  const conversationUrl = readString(lead, "id") ? `/contatos/${readString(lead, "id")}` : null;
  await dispatchAlert(
    WORKFLOW_REMINDER_EVENT,
    { message, leadName, leadId: readString(lead, "id") },
    {
      bypassRules: {
        title: leadName ? `Lembrete · ${leadName}` : "Lembrete",
        body: message,
        severity: "warning",
        audience: { kind: "user", userIds: [recipientId] },
        orgId: organizationId,
        createdBy: "SYSTEM",
        actionUrl: conversationUrl,
      },
    },
  );
  return { output: { recipientId, message }, status: "SUCCESS" };
};

// ─── Avisar a equipe (FlowAstro, spec 0156) ──────────────────

/** Não trava o fluxo do cliente (RNF-2): sem ninguém para avisar, registra e segue. */
function skipped(reason: string): NodeExecutionResult {
  return { output: { skipped: reason }, status: "SUCCESS" };
}

/** Membros escolhidos que ainda são da empresa, mais o responsável pelo lead, sem repetir (CB-3, CB-6, RNF-4). */
async function resolveRecipientIds(params: { recipients: NotifyRecipients; organizationId: string; responsibleId: string | null }): Promise<string[]> {
  const candidateIds = [...new Set([...(params.recipients.responsible && params.responsibleId ? [params.responsibleId] : []), ...params.recipients.userIds])];
  if (candidateIds.length === 0) return [];
  const members = await prisma.member.findMany({
    where: { organizationId: params.organizationId, userId: { in: candidateIds } },
    select: { userId: true },
  });
  const memberIds = new Set(members.map((member) => member.userId));
  return candidateIds.filter((userId) => memberIds.has(userId));
}

/** Quem desligou o WhatsApp deste aviso nas preferências não recebe; sem preferência gravada, recebe. */
async function wantsWhatsApp(userId: string, organizationId: string): Promise<boolean> {
  const preference = await prisma.userNotificationPreference.findUnique({
    where: { userId_organizationId_notifType: { userId, organizationId, notifType: NOTICE_TYPE } },
    select: { whatsApp: true },
  });
  return preference?.whatsApp !== false;
}

type WhatsAppOutcome = "sent" | "template" | "window_closed" | "no_stars" | "failed";

/**
 * WhatsApp do aviso pelo número do fluxo (spec 0156, D-2 e D-6): confere a janela de 24h do destino, cai no template
 * reserva quando ela está fechada e não grava em conversa nenhuma.
 */
async function sendNoticeWhatsApp(params: {
  resolved: ResolvedOutboundProvider;
  trackingId: string;
  organizationId: string;
  phone: string;
  text: string;
  fallbackTemplate: WorkflowTemplateContent | null;
}): Promise<{ outcome: WhatsAppOutcome; messageId?: string }> {
  try {
    const isWindowOpen = await isPhoneWindowOpen(params.resolved, { trackingId: params.trackingId, phone: params.phone });
    const template = isWindowOpen ? null : params.fallbackTemplate;
    if (!isWindowOpen && !template) return { outcome: "window_closed" };
    if (template) assertTemplateSendable(params.resolved, template);
    const charge = await chargeStarsByAction(params.organizationId, "message_send", {
      appSlug: "message_send",
      description: "FlowAstro — Avisar a equipe",
    });
    if (!charge.success) return { outcome: "no_stars" };
    if (template) {
      const quickReplies = await loadTemplateQuickReplies({
        trackingId: params.trackingId,
        organizationId: params.organizationId,
        template,
      });
      const sent = await params.resolved.provider.sendTemplate({
        kind: "template",
        to: params.phone,
        templateName: template.templateName,
        languageCode: template.languageCode,
        headerParameters: template.headerParameters.length ? template.headerParameters : undefined,
        bodyParameters: template.bodyParameters.length ? template.bodyParameters : undefined,
        buttonParameters: toTemplateButtonParameters(template, quickReplies),
      });
      return { outcome: "template", messageId: sent.externalMessageId };
    }
    const sent = await params.resolved.provider.sendText({ kind: "text", to: params.phone, body: params.text });
    return { outcome: "sent", messageId: sent.externalMessageId };
  } catch (error) {
    console.warn("[notify-team] aviso por WhatsApp falhou", error);
    return { outcome: "failed" };
  }
}

async function notifyChosenRecipients(params: {
  nodeId: string;
  data: Record<string, unknown>;
  context: WorkflowContext;
  dryRun: boolean;
  recipients: NotifyRecipients;
}): Promise<NodeExecutionResult> {
  const { nodeId, context, recipients } = params;
  const options = parseNotifyTeamOptions(params.data);
  if (!options.message.trim()) return { output: { error: "message_missing" }, status: "FAILED", errorMessage: "Aviso sem mensagem." };
  if (!hasNotifyRecipient(recipients)) return skipped("recipient_missing");

  // Um aviso por execução: o fluxo que volta ao bloco num laço não repete (RNF-3).
  const previousOutput = (context.nodeOutputs?.[nodeId] ?? null) as { notifiedUserIds?: unknown } | null;
  if (Array.isArray(previousOutput?.notifiedUserIds)) return { output: previousOutput, status: "SUCCESS" };

  const leadId = readString(context.lead as Record<string, unknown> | undefined, "id");
  if (!leadId) return { output: { error: "lead_missing" }, status: "FAILED", errorMessage: "Fluxo sem lead no contexto" };
  const lead = await prisma.lead.findUnique({
    where: { id: leadId },
    select: { name: true, phone: true, responsibleId: true, trackingId: true, tracking: { select: { organizationId: true } } },
  });
  if (!lead) return { output: { error: "lead_missing" }, status: "FAILED", errorMessage: "Lead não encontrado" };
  const { organizationId } = lead.tracking;

  const fillText = (await createMessageFiller(context, leadId)) ?? ((text: string) => interpolate(context, text));
  const message = fillText(options.message).trim();
  const recipientIds = await resolveRecipientIds({ recipients, organizationId, responsibleId: lead.responsibleId });
  // Número digitado aceita variável; o que não vira telefone é pulado (CB-5), e o do próprio lead também (CB-7).
  const leadPhone = toNotifyPhone(lead.phone ?? "");
  const typedPhones = recipients.phones.map((rawPhone) => ({ rawPhone, phone: toNotifyPhone(fillText(rawPhone)) }));
  const invalidPhones = typedPhones.filter((typed) => !typed.phone).map((typed) => typed.rawPhone);
  const phones = [...new Set(typedPhones.flatMap((typed) => (typed.phone && typed.phone !== leadPhone ? [typed.phone] : [])))];
  if (params.dryRun) return { output: { dryRun: true, recipientIds, phones, invalidPhones, message }, status: "SUCCESS" };
  if (recipientIds.length === 0 && phones.length === 0) return skipped("recipient_missing");

  const conversation = await prisma.conversation.findFirst({ where: { leadId, trackingId: lead.trackingId }, select: { id: true } });
  let summaryOutcome: string | null = null;
  let summaryText = "";
  if (options.includeAiSummary) {
    const summary = conversation ? await summarizeLeadConversation({ organizationId, conversationId: conversation.id }) : ({ kind: "no_messages" } as const);
    summaryOutcome = summary.kind;
    summaryText = summary.kind === "ok" ? summary.text : SUMMARY_UNAVAILABLE;
  }

  const leadLabel = lead.name && lead.name !== "Sem nome" ? lead.name : (lead.phone ?? "Cliente");
  const title = `Aviso do atendimento · ${leadLabel}`;
  const body = summaryText ? `${message}\n\n*Resumo da conversa*\n${summaryText}` : message;
  const actionUrl = conversation ? `/tracking-chat/${conversation.id}` : `/contatos/${leadId}`;
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "";

  const resolved = await resolveOutboundProvider(lead.trackingId).catch((error: unknown) => {
    console.warn("[notify-team] número do fluxo indisponível", error);
    return null;
  });
  const fallbackTemplate = toWorkflowTemplateContent(params.data.fallbackTemplate, fillText);
  const whatsAppSent: Record<string, WhatsAppOutcome> = {};
  // O aviso não fica gravado em conversa (D-6): o wamid é o que liga a execução à recusa que a Meta manda depois.
  const whatsAppMessageIds: Record<string, string> = {};
  const sendTo = async (phone: string, text: string) => {
    if (whatsAppSent[phone] || phone === leadPhone) return;
    const result = resolved
      ? await sendNoticeWhatsApp({ resolved, trackingId: lead.trackingId, organizationId, phone, text, fallbackTemplate })
      : { outcome: "failed" as const };
    whatsAppSent[phone] = result.outcome;
    if (result.messageId) whatsAppMessageIds[phone] = result.messageId;
  };

  const notifiedUserIds: string[] = [];
  const phonesByUser = options.sendWhatsApp && recipientIds.length > 0 ? await loadMemberPhones({ organizationId, userIds: recipientIds }) : new Map<string, string[]>();
  for (const userId of recipientIds) {
    const notification = await createNotification({
      userId,
      organizationId,
      type: NOTICE_TYPE,
      title,
      body,
      appKey: "tracking",
      actionUrl,
      metadata: { leadId, workflowId: context.workflowId ?? null, nodeId },
      severity: "warning",
      skipWhatsApp: true,
    }).catch((error: unknown) => {
      console.warn("[notify-team] aviso no sino falhou", error);
      return null;
    });
    if (notification) notifiedUserIds.push(userId);

    const memberPhone = phonesByUser.get(userId)?.[0];
    if (!memberPhone || !(await wantsWhatsApp(userId, organizationId))) continue;
    await sendTo(memberPhone, `*${title}*\n\n${body}\n\nAbrir: ${appUrl}${actionUrl}`);
  }
  // Número digitado pode não ter acesso à plataforma: vai sem o link (RF-6).
  for (const phone of phones) await sendTo(phone, `*${title}*\n\n${body}`);

  return {
    output: {
      notifiedUserIds,
      whatsAppSent,
      ...(Object.keys(whatsAppMessageIds).length > 0 ? { whatsAppMessageIds } : {}),
      ...(invalidPhones.length > 0 ? { invalidPhones } : {}),
      ...(summaryOutcome ? { summary: summaryOutcome } : {}),
    },
    status: "SUCCESS",
  };
}
