// Envia uma mensagem ao cliente já programada (spec 0185, D-4). Relê tudo na hora: o agendamento ou a configuração podem ter mudado.
import "server-only";
import prisma from "@/lib/prisma";
import { Prisma } from "@/generated/prisma/client";
import type { AgendaClientMessageKind } from "@/generated/prisma/enums";
import { chargeStarsByAction } from "@/features/stars/lib/charge-by-action";
import { buildAppointmentPublicUrl } from "@/features/astro/actions/agenda/schedule-steps";
import { NO_REMINDER_TAG_SLUG } from "@/features/tracking-chat-ai/lib/appointment-reminder";
import { loadApprovedTemplates } from "@/app/router/integrations/list-whatsapp-templates";
import { isLeadWindowOpen, resolveWorkflowProvider } from "@/features/tracking-executions/lib/workflow-outbound";
import { ensureLeadConversation, sendTemplateMessage } from "@/features/tracking-executions/lib/send-template-to-lead";
import { sendTextMessage } from "@/features/tracking-executions/components/send-message/message/send-text-message";
import { DEFAULT_AGENDA_TIMEZONE } from "@/features/agenda/server/agenda-slots";
import {
  BEFORE_START_KINDS,
  renderClientMessage,
  type ClientMessageValues,
  type ClientMessageVariableKey,
} from "@/features/agenda/lib/client-messages";

type DeliveryOutcome = "sent" | "skipped" | "failed" | "ignored";

function formatInAgendaTimeZone(date: Date, options: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat("pt-BR", { timeZone: DEFAULT_AGENDA_TIMEZONE, ...options }).format(date);
}

function toMessageValues(params: { appointmentId: string; startsAt: Date; leadName: string | null; agendaName: string }): ClientMessageValues {
  const date = formatInAgendaTimeZone(params.startsAt, { day: "2-digit", month: "2-digit" });
  const time = formatInAgendaTimeZone(params.startsAt, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  const firstName = params.leadName?.trim().split(/\s+/)[0] || "tudo bem";
  return {
    nome: firstName,
    data: date,
    hora: time,
    data_hora: `${date} às ${time}`,
    agenda: params.agendaName,
    link_remarcar: buildAppointmentPublicUrl(params.appointmentId),
  };
}

function describeError(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  return message.slice(0, 300) || "Erro desconhecido no envio";
}

async function finish(id: string, outcome: Exclude<DeliveryOutcome, "sent" | "ignored">, reason: string): Promise<DeliveryOutcome> {
  await prisma.appointmentMessage.update({
    where: { id },
    data: { status: outcome === "skipped" ? "SKIPPED" : "FAILED", reason },
  });
  return outcome;
}

async function hasNoReminderTag(leadId: string, organizationId: string): Promise<boolean> {
  const tag = await prisma.leadTag.findFirst({
    where: { leadId, tag: { organizationId, slug: NO_REMINDER_TAG_SLUG } },
    select: { leadId: true },
  });
  return tag !== null;
}

export async function deliverAppointmentMessage(appointmentMessageId: string): Promise<DeliveryOutcome> {
  const row = await prisma.appointmentMessage.findUnique({
    where: { id: appointmentMessageId },
    select: {
      id: true,
      kind: true,
      status: true,
      organizationId: true,
      appointment: {
        select: {
          id: true,
          startsAt: true,
          status: true,
          lead: { select: { id: true, name: true, phone: true } },
          agenda: {
            select: {
              name: true,
              trackingId: true,
              clientMessages: {
                select: { kind: true, isEnabled: true, text: true, templateName: true, templateLanguage: true, templateParams: true },
              },
            },
          },
        },
      },
    },
  });
  if (!row || row.status !== "SCHEDULED") return "ignored";

  const { appointment } = row;
  const config = appointment.agenda.clientMessages.find((message) => message.kind === row.kind);
  if (!config?.isEnabled) return finish(row.id, "skipped", "Mensagem desligada");
  const lead = appointment.lead;
  if (!lead?.phone) return finish(row.id, "skipped", "Cliente sem telefone");

  const isBeforeStart = BEFORE_START_KINDS.includes(row.kind as AgendaClientMessageKind);
  if (appointment.status === "CANCELLED" && row.kind !== "CANCELLED") return finish(row.id, "skipped", "Agendamento cancelado");
  if (isBeforeStart && (appointment.status === "DONE" || appointment.status === "NO_SHOW")) {
    return finish(row.id, "skipped", "Agendamento já encerrado");
  }
  if (row.kind === "CONFIRMATION" && appointment.status === "CONFIRMED") return finish(row.id, "skipped", "Agendamento já confirmado");
  if (isBeforeStart && appointment.startsAt.getTime() <= Date.now()) return finish(row.id, "skipped", "O horário já passou");
  if (isBeforeStart && (await hasNoReminderTag(lead.id, row.organizationId))) {
    return finish(row.id, "skipped", "Cliente pediu para não receber lembretes");
  }

  const trackingId = appointment.agenda.trackingId;
  let resolved;
  try {
    resolved = await resolveWorkflowProvider(trackingId);
  } catch {
    return finish(row.id, "failed", "WhatsApp da agenda desconectado");
  }

  const values = toMessageValues({ appointmentId: appointment.id, startsAt: appointment.startsAt, leadName: lead.name, agendaName: appointment.agenda.name });
  const isWindowOpen = await isLeadWindowOpen(resolved, { leadId: lead.id, trackingId });
  const hasTemplate = resolved.providerId === "meta-cloud" && Boolean(config.templateName && config.templateLanguage);
  if (!isWindowOpen && !hasTemplate) return finish(row.id, "skipped", "Conversa fechada há mais de 24 h e sem modelo aprovado");

  let templateContent = null;
  if (!isWindowOpen) {
    try {
      const templates = await loadApprovedTemplates({ trackingId, organizationId: row.organizationId });
      const template = templates.find((candidate) => candidate.name === config.templateName && candidate.language === config.templateLanguage);
      if (!template) return finish(row.id, "failed", `O modelo "${config.templateName}" não está aprovado na Meta`);
      const bodyParameters = config.templateParams.map((key) => values[key as ClientMessageVariableKey] ?? "");
      if (bodyParameters.length < template.bodyVariableCount) return finish(row.id, "failed", "O modelo tem variáveis sem valor escolhido");
      templateContent = {
        templateName: template.name,
        languageCode: template.language,
        headerText: template.headerText,
        bodyText: template.bodyText,
        headerParameters: [],
        bodyParameters: bodyParameters.slice(0, template.bodyVariableCount),
      };
    } catch (error) {
      return finish(row.id, "failed", describeError(error));
    }
  }

  let conversationId: string;
  try {
    conversationId = await ensureLeadConversation(trackingId, { id: lead.id, phone: lead.phone });
  } catch (error) {
    return finish(row.id, "failed", describeError(error));
  }

  // Trava o registro antes de cobrar e enviar: outra execução ou nova tentativa do Inngest não manda de novo.
  // Só vira SENT depois que o WhatsApp aceita; SENDING parado é recuperado pelo "Enviar agora".
  const { count: claimedCount } = await prisma.appointmentMessage.updateMany({
    where: { id: row.id, status: "SCHEDULED" },
    data: { status: "SENDING", reason: null },
  });
  if (claimedCount === 0) return "ignored";

  try {
    const charge = await chargeStarsByAction(row.organizationId, "message_send", {
      appSlug: "message_send",
      description: `Agenda — mensagem ao cliente (${row.kind})`,
    });
    if (!charge.success) return finish(row.id, "failed", "Sem saldo de Stars");
  } catch (error) {
    return finish(row.id, "failed", describeError(error));
  }

  try {
    let externalMessageId: string | null;
    let body: string;
    if (templateContent) {
      const sent = await sendTemplateMessage({ resolved, conversationId, toPhone: lead.phone, template: templateContent, trackingId });
      const stored = await prisma.message.findUnique({ where: { id: sent.messageId }, select: { messageId: true, body: true } });
      externalMessageId = stored?.messageId ?? null;
      body = stored?.body ?? templateContent.bodyText;
    } else {
      body = renderClientMessage(config.text, values);
      const sent = await sendTextMessage({ body, conversationId, leadPhone: lead.phone, provider: resolved.provider });
      externalMessageId = sent.externalMessageId;
    }
    await prisma.appointmentMessage.update({
      where: { id: row.id },
      data: {
        status: "SENT",
        sentAt: new Date(),
        channel: templateContent ? "template" : "text",
        body,
        externalMessageId,
        reason: null,
      },
    });
    return "sent";
  } catch (error) {
    // Erro do banco aqui só acontece depois de o WhatsApp aceitar a mensagem: ela saiu, só não ficou registrada no chat.
    if (isDatabaseError(error)) {
      await prisma.appointmentMessage.update({
        where: { id: row.id },
        data: { status: "SENT", sentAt: new Date(), reason: "Enviada, mas não apareceu no chat" },
      });
      return "sent";
    }
    return finish(row.id, "failed", describeError(error));
  }
}

function isDatabaseError(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError ||
    error instanceof Prisma.PrismaClientUnknownRequestError ||
    error instanceof Prisma.PrismaClientValidationError
  );
}
