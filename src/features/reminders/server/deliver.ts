// Entrega de uma ocorrência de lembrete personalizado (spec 0188, D-4). Usada pelo Inngest e pelo "Enviar agora".
import "server-only";
import prisma from "@/lib/prisma";
import { chargeStarsByAction } from "@/features/stars/lib/charge-by-action";
import { loadApprovedTemplates } from "@/app/router/integrations/list-whatsapp-templates";
import { resolveOutboundProvider } from "@/features/tracking-chat/lib/providers";
import { isFreeFormWindowOpenForPhone } from "@/features/tracking-chat/lib/providers/automated-outbound";
import { findOrganizationSenderInstance } from "@/features/tracking-chat/lib/providers/send-org-document";
import {
  renderCustomReminderText,
  TEMPLATE_NAME_FALLBACK,
  type CustomReminderValues,
  type CustomReminderVariableKey,
} from "@/features/reminders/lib/custom-reminder";

export type ReminderDeliveryResult =
  | { outcome: "sent" }
  | { outcome: "skipped" | "failed"; reason: string }
  | { outcome: "ignored" };

const BRAZIL_TIME_ZONE = "America/Sao_Paulo";

function toValues(
  scheduledAt: Date,
  recipientName: string | null,
): CustomReminderValues {
  const format = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat("pt-BR", {
      timeZone: BRAZIL_TIME_ZONE,
      ...options,
    }).format(scheduledAt);
  return {
    nome: recipientName?.trim().split(/\s+/)[0] ?? "",
    data: format({ day: "2-digit", month: "2-digit" }),
    hora: format({ hour: "2-digit", minute: "2-digit", hourCycle: "h23" }),
  };
}

function describeError(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  return message.slice(0, 300) || "Erro desconhecido no envio";
}

async function finish(
  occurrenceId: string,
  outcome: "skipped" | "failed",
  reason: string,
): Promise<ReminderDeliveryResult> {
  await prisma.reminderOccurrence.update({
    where: { id: occurrenceId },
    data: { status: outcome === "skipped" ? "SKIPPED" : "FAILED", reason },
  });
  return { outcome, reason };
}

export async function deliverReminderOccurrence(
  occurrenceId: string,
): Promise<ReminderDeliveryResult> {
  // Pega a ocorrência de uma vez: dois disparos juntos (Inngest e "Enviar agora") nunca mandam duas mensagens.
  const { count: claimedCount } = await prisma.reminderOccurrence.updateMany({
    where: { id: occurrenceId, status: "SCHEDULED" },
    data: { status: "SENDING", attempts: { increment: 1 }, reason: null },
  });
  if (claimedCount === 0) return { outcome: "ignored" };

  const occurrence = await prisma.reminderOccurrence.findUnique({
    where: { id: occurrenceId },
    select: {
      id: true,
      scheduledAt: true,
      recipientPhone: true,
      recipientName: true,
      reminder: {
        select: {
          organizationId: true,
          isActive: true,
          message: true,
          title: true,
          trackingId: true,
          templateName: true,
          templateLanguage: true,
          templateParams: true,
        },
      },
    },
  });
  if (!occurrence?.recipientPhone || !occurrence.reminder.organizationId) {
    return finish(
      occurrenceId,
      "failed",
      "Lembrete sem destinatário ou sem empresa",
    );
  }
  const { reminder } = occurrence;
  const organizationId = reminder.organizationId as string;
  const phone = occurrence.recipientPhone;
  if (!reminder.isActive)
    return finish(occurrenceId, "skipped", "Lembrete desligado");
  if (!reminder.trackingId)
    return finish(
      occurrenceId,
      "failed",
      "Nenhum número escolhido para enviar",
    );

  let sendMessage: () => Promise<{ externalMessageId: string }>;
  try {
    const instance = await findOrganizationSenderInstance(
      organizationId,
      reminder.trackingId,
    );
    if (!instance)
      return finish(
        occurrenceId,
        "failed",
        "O número que envia está desconectado",
      );
    const resolved = await resolveOutboundProvider(instance.trackingId);
    const values = toValues(occurrence.scheduledAt, occurrence.recipientName);
    const isWindowOpen = await isFreeFormWindowOpenForPhone(resolved, {
      trackingId: instance.trackingId,
      phone,
    });

    if (isWindowOpen) {
      const body = renderCustomReminderText(reminder.message, values);
      sendMessage = () =>
        resolved.provider.sendText({
          kind: "text",
          to: phone,
          body,
          markPreviousAsRead: false,
        });
    } else {
      if (!reminder.templateName || !reminder.templateLanguage) {
        return finish(
          occurrenceId,
          "skipped",
          "Número oficial: a conversa está fechada há mais de 24 h e o lembrete não tem modelo da Meta",
        );
      }
      const templates = await loadApprovedTemplates({
        trackingId: instance.trackingId,
        organizationId,
      });
      const template = templates.find(
        (candidate) =>
          candidate.name === reminder.templateName &&
          candidate.language === reminder.templateLanguage,
      );
      if (!template)
        return finish(
          occurrenceId,
          "failed",
          `O modelo "${reminder.templateName}" não está aprovado na Meta`,
        );
      const bodyParameters = reminder.templateParams.map(
        (key) =>
          values[key as CustomReminderVariableKey] ||
          (key === "nome" ? TEMPLATE_NAME_FALLBACK : ""),
      );
      if (bodyParameters.length < template.bodyVariableCount) {
        return finish(
          occurrenceId,
          "failed",
          "O modelo tem variáveis sem valor escolhido",
        );
      }
      sendMessage = () =>
        resolved.provider.sendTemplate({
          kind: "template",
          to: phone,
          templateName: template.name,
          languageCode: template.language,
          bodyParameters: bodyParameters.slice(0, template.bodyVariableCount),
          markPreviousAsRead: false,
        });
    }
  } catch (error) {
    return finish(occurrenceId, "failed", describeError(error));
  }

  const charge = await chargeStarsByAction(organizationId, "message_send", {
    appSlug: "message_send",
    description: `Lembrete — ${reminder.title ?? "personalizado"}`,
  });
  if (!charge.success)
    return finish(occurrenceId, "failed", "Saldo de Stars insuficiente");

  let externalMessageId: string;
  try {
    ({ externalMessageId } = await sendMessage());
  } catch (error) {
    return finish(occurrenceId, "failed", describeError(error));
  }

  // O WhatsApp já aceitou: daqui em diante a ocorrência nunca vira "Falhou".
  try {
    await prisma.reminderOccurrence.update({
      where: { id: occurrenceId },
      data: {
        status: "SENT",
        sent: true,
        sentAt: new Date(),
        externalMessageId,
        reason: null,
      },
    });
  } catch (error) {
    console.error(
      "[custom-reminder] enviada, mas não foi possível gravar o status",
      { occurrenceId, error },
    );
  }
  return { outcome: "sent" };
}

/** Entrega as ocorrências programadas de uma vez do lembrete, se ele ainda estiver nela (spec 0188, D-3). */
export async function deliverDueReminderOccurrences(
  reminderId: string,
  firedAt: Date,
): Promise<{ isStale: boolean; sent: number }> {
  const reminder = await prisma.reminder.findUnique({
    where: { id: reminderId },
    select: { isActive: true, nextRemindAt: true },
  });
  if (
    !reminder?.isActive ||
    reminder.nextRemindAt?.getTime() !== firedAt.getTime()
  )
    return { isStale: true, sent: 0 };

  const occurrences = await prisma.reminderOccurrence.findMany({
    where: { reminderId, scheduledAt: firedAt, status: "SCHEDULED" },
    select: { id: true },
  });
  let sent = 0;
  for (const occurrence of occurrences) {
    const result = await deliverReminderOccurrence(occurrence.id);
    if (result.outcome === "sent") sent += 1;
  }
  return { isStale: false, sent };
}
