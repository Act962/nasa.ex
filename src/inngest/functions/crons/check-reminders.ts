import { inngest } from "@/inngest/client";
import prisma from "@/lib/prisma";
import { resolveOutboundProvider } from "@/features/tracking-chat/lib/providers";
import {
  isFreeFormWindowOpen,
  toLegacyUazapiMessageId,
  toPhoneDigits,
} from "@/features/tracking-chat/lib/providers/automated-outbound";
import { computeNextRemindAt } from "@/lib/reminder-recurrence";
import { deliverDueReminderOccurrences } from "@/features/reminders/server/deliver";
import { advanceCustomReminder } from "@/features/reminders/server/occurrences";
import { sendTemplateToLead } from "@/features/tracking-executions/lib/send-template-to-lead";
import { parseAiCapabilities } from "@/features/tracking-chat-ai/lib/capabilities";
import { extractReminderDetail } from "@/features/tracking-chat-ai/lib/appointment-reminder";
import { createNotification } from "@/features/admin/lib/notification-service";
import { chargeStarsByAction } from "@/features/stars/lib/charge-by-action";
import { pusherServer } from "@/lib/pusher";
import {
  CreatedMessageProps,
  MessageStatus,
} from "@/features/tracking-chat/types";
import { v4 as uuidv4 } from "uuid";
import dayjs from "dayjs";
import "dayjs/locale/pt-br";

export type ReminderCreatedEvent = {
  data: { reminderId: string };
};

export const processReminder = inngest.createFunction(
  { id: "process-reminder", retries: 2 },
  { event: "reminder/created" },
  async ({ event, step }) => {
    const { reminderId } = event.data as ReminderCreatedEvent["data"];

    // 1. Carrega o lembrete para saber quando hibernar
    const reminder = await step.run("load-reminder", () =>
      prisma.reminder.findUnique({
        where: { id: reminderId },
        include: {
          lead: { select: { id: true, name: true } },
          tracking: {
            select: {
              id: true,
              organizationId: true,
              whatsappInstance: { select: { status: true } },
            },
          },
        },
      }),
    );

    if (!reminder || !reminder.isActive || !reminder.nextRemindAt) {
      return { skipped: "reminder_inactive_or_not_found" };
    }

    // Lembrete personalizado do FlowAstro (spec 0188, D-3): ocorrências por destinatário, com status e modelo próprio.
    if (reminder.recipientPhones.length > 0) {
      const firedAt = new Date(reminder.nextRemindAt);
      await step.sleepUntil("wait-until-remind-at", firedAt);
      const delivery = await step.run("deliver-custom-reminder", () => deliverDueReminderOccurrences(reminderId, firedAt));
      if (delivery.isStale) return { skipped: "custom_reminder_changed_during_sleep" };
      const nextRemindAtIso = await step.run("advance-custom-reminder", async () => {
        const advance = await advanceCustomReminder(reminderId, firedAt);
        return advance.status === "advanced" ? (advance.next?.toISOString() ?? null) : null;
      });
      if (nextRemindAtIso) {
        await step.run("schedule-next-custom-reminder", () =>
          inngest.send({ name: "reminder/created", data: { reminderId } }),
        );
      }
      return { sent: delivery.sent, nextRemindAt: nextRemindAtIso };
    }

    // 2. Hiberna exatamente até o horário do lembrete
    // new Date() garante que funciona mesmo que Inngest serialise o valor como string
    await step.sleepUntil(
      "wait-until-remind-at",
      new Date(reminder.nextRemindAt),
    );

    // 3. Recarrega para confirmar que ainda está ativo (pode ter sido cancelado durante a espera)
    const fresh = await step.run("reload-reminder", () =>
      prisma.reminder.findUnique({
        where: { id: reminderId, isActive: true },
        include: {
          lead: {
            select: {
              id: true,
              name: true,
              email: true,
              phone: true,
              temperature: true,
              createdAt: true,
              publicToken: true,
              source: true,
              conversation: { select: { id: true } },
              status: { select: { name: true } },
              tracking: { select: { name: true } },
            },
          },
          conversation: { select: { id: true, leadId: true } },
          createdBy: { select: { id: true, name: true } },
          tracking: {
            select: {
              id: true,
              organizationId: true,
              whatsappInstance: { select: { status: true } },
            },
          },
          action: {
            select: {
              id: true,
              title: true,
              workspaceId: true,
              organizationId: true,
              participants: { select: { userId: true } },
            },
          },
        },
      }),
    );

    if (!fresh) {
      return { skipped: "cancelled_during_sleep" };
    }

    // 4. Envia WhatsApp se houver instância conectada e telefone configurado
    const instance = fresh.tracking?.whatsappInstance;
    const phone = fresh.notifyPhone;
    let sent = false;

    const lead = fresh.lead;
    const variableMap: Record<string, string> = {
      "{{name}}": lead?.name ?? "",
      "{{nome}}": lead?.name ?? "",
      "{{email}}": lead?.email ?? "",
      "{{phone}}": lead?.phone ?? "",
      "{{contato}}": lead?.phone ?? "",
      "{{data}}": lead?.createdAt
        ? dayjs(lead.createdAt).locale("pt-br").format("DD/MM/YYYY")
        : "",
      "{{data-t}}": lead?.createdAt
        ? dayjs(lead.createdAt).locale("pt-br").format("DD/MM/YYYY HH:mm")
        : "",
      "{{temp}}": lead?.temperature ?? "",
      "{{track}}": lead?.tracking?.name ?? "",
      "{{status}}": lead?.status?.name ?? "",
      "{{fonte}}": lead?.source ?? "",
      "{{public_link}}": lead?.publicToken ?? "",
    };
    let resolvedMessage = fresh.message;
    for (const [key, val] of Object.entries(variableMap)) {
      resolvedMessage = resolvedMessage.replaceAll(key, val);
    }

    const trackingId = fresh.tracking?.id;

    // O telefone do lembrete pode ser o do lead ou o de alguém da equipe. Na
    // API Oficial só dá pra mandar texto livre ao lead, com a janela de 24h
    // aberta; fora disso o WhatsApp é pulado (sino e push seguem).
    const leadPhoneDigits = toPhoneDigits(fresh.lead?.phone ?? "");
    const isLeadPhone =
      Boolean(phone) &&
      leadPhoneDigits.length >= 8 &&
      toPhoneDigits(phone ?? "").endsWith(leadPhoneDigits.slice(-8));
    const leadConversationId = isLeadPhone
      ? (fresh.conversation?.id ?? fresh.lead?.conversation?.id ?? null)
      : null;
    const canSendWhatsapp =
      Boolean(phone) && Boolean(trackingId) && instance?.status === "CONNECTED"
        ? await step.run("check-whatsapp-window", async () =>
            isFreeFormWindowOpen(
              await resolveOutboundProvider(trackingId as string),
              leadConversationId,
            ),
          )
        : false;

    // Lembrete de agendamento ao cliente com a janela de 24 h fechada (spec 0084, RF-18):
    // sai pelo template que a empresa escolheu no Chatbot IA. Sem template, segue como antes (não envia).
    if (phone && trackingId && !canSendWhatsapp && isLeadPhone && fresh.lead && instance?.status === "CONNECTED") {
      const reminderLeadId = fresh.lead.id;
      const reminderDetail = extractReminderDetail(fresh.message);
      const leadFirstName = fresh.lead.name.trim().split(/\s+/)[0] ?? "";
      const templateOutcome = await step.run("send-reminder-template", async () => {
        const aiSettings = await prisma.aiSettings.findUnique({
          where: { trackingId },
          select: { capabilities: true },
        });
        const templateName = parseAiCapabilities(aiSettings?.capabilities).reminder.templateName;
        if (!templateName || !reminderDetail) return { sent: false, reason: "no_reminder_template" };
        try {
          await sendTemplateToLead({
            leadId: reminderLeadId,
            trackingId,
            template: {
              templateName,
              languageCode: "pt_BR",
              headerText: null,
              bodyText: resolvedMessage,
              headerParameters: [],
              bodyParameters: [leadFirstName, reminderDetail],
            },
          });
          return { sent: true, reason: null };
        } catch (templateError) {
          return {
            sent: false,
            reason: templateError instanceof Error ? templateError.message.slice(0, 200) : "template_failed",
          };
        }
      });
      if (templateOutcome.sent) sent = true;
      else console.warn(`[reminder] lembrete ${reminderId} fora da janela não enviado: ${templateOutcome.reason}`);
    }

    if (phone && trackingId && canSendWhatsapp) {
      const message = resolvedMessage;

      const orgId = fresh.tracking?.organizationId;
      if (orgId) {
        const charge = await step.run("charge-reminder-message", () =>
          chargeStarsByAction(orgId, "message_send", {
            appSlug: "message_send",
            description: `Lembrete — ${fresh.lead?.name ?? "sem lead"}`,
          }),
        );
        if (!charge.success) {
          return { skipped: "insufficient_stars", reminderId };
        }
      }

      const sendResponse = await step.run("send-whatsapp", async () => {
        const resolved = await resolveOutboundProvider(trackingId);
        const sent = await resolved.provider.sendText({
          kind: "text",
          to: phone,
          body: message,
        });
        const sentTimestamp = (sent.raw as { messageTimestamp?: unknown } | null)
          ?.messageTimestamp;
        return {
          messageid: toLegacyUazapiMessageId(sent),
          messageTimestamp:
            typeof sentTimestamp === "number" ? sentTimestamp : null,
        };
      });

      sent = true;

      // Salva a mensagem na conversa do tracking, se houver
      const conversationId =
        fresh.conversation?.id ?? fresh.lead?.conversation?.id ?? null;

      if (conversationId) {
        const externalMessageId = sendResponse?.messageid ?? uuidv4();
        const senderName = fresh.createdBy?.name ?? null;
        const currentUserId = fresh.createdBy?.id ?? "";

        await step.run("save-message-in-conversation", async () => {
          const ts = sendResponse?.messageTimestamp;
          const parsed = ts ? new Date(ts) : null;
          const createdAt =
            parsed && !isNaN(parsed.getTime()) ? parsed : new Date();

          try {
            const created = await prisma.message.create({
              data: {
                conversationId,
                body: message,
                messageId: externalMessageId,
                fromMe: true,
                status: MessageStatus.SENT,
                senderName,
                createdAt,
              },
              select: {
                id: true,
                messageId: true,
                body: true,
                createdAt: true,
                fromMe: true,
                status: true,
                mediaUrl: true,
                mediaType: true,
                mediaCaption: true,
                mimetype: true,
                fileName: true,
                quotedMessageId: true,
                conversationId: true,
                senderId: true,
                senderName: true,
                conversation: {
                  select: {
                    id: true,
                    lead: { select: { id: true, name: true } },
                  },
                },
              },
            });

            const messageCreated: CreatedMessageProps = {
              ...created,
              currentUserId,
            };

            await pusherServer.trigger(
              created.conversationId,
              "message:created",
              messageCreated,
            );
          } catch (err) {
            console.error(
              "[reminder] failed to persist message in conversation",
              err,
            );
          }
        });
      }
    }

    // 4b. Se houver action vinculada, notificar participantes via in-app
    if (fresh.action) {
      const action = fresh.action;
      const targetIds = action.participants.map((p) => p.userId);
      const truncated =
        resolvedMessage.length > 60
          ? resolvedMessage.slice(0, 60) + "…"
          : resolvedMessage;
      const actionUrl = `/workspaces/${action.workspaceId}?actionId=${action.id}`;

      await step.run("notify-action-participants", () =>
        Promise.allSettled(
          targetIds.map((userId) =>
            createNotification({
              userId,
              organizationId: action.organizationId ?? undefined,
              type: "CUSTOM",
              appKey: "explorer",
              title: `🔔 Lembrete: ${truncated}`,
              body: `Sobre: ${action.title}`,
              actionUrl,
              metadata: {
                kind: "action_reminder",
                actionId: action.id,
                reminderId: fresh.id,
              },
            }),
          ),
        ),
      );

      // Alert engine — aditivo. Permite que o user configure regras
      // específicas pra `agenda.reminder_fired` com severidade/canal
      // diferente (ex: WhatsApp + popup crítico pra lembretes VIP).
      // O createNotification acima continua disparando a notif passiva
      // padrão pra retrocompat.
      await step.run("alert-engine-reminder-fired", async () => {
        const { eventBus } = await import("@/features/alerts/lib/event-bus");
        await eventBus.publish("agenda.reminder_fired", {
          actionId: action.id,
          reminderId: fresh.id,
          orgId: action.organizationId ?? "",
          participantUserIds: targetIds,
        });
      });

      sent = true;
    }

    // 5. Registra a ocorrência no histórico
    await step.run("save-occurrence", () =>
      prisma.reminderOccurrence.create({
        data: {
          reminderId: fresh.id,
          scheduledAt: new Date(fresh.nextRemindAt!), // reconverte string → Date após serialização
          sent,
          sentAt: sent ? new Date() : null,
          status: sent ? "SENT" : "SKIPPED",
        },
      }),
    );

    // 6. Calcula a próxima data e atualiza o lembrete
    // Inngest serializa step.run via JSON, então Date vira string — reconvertemos antes de passar
    const nextRemindAt = computeNextRemindAt({
      recurrenceType: fresh.recurrenceType,
      dayOfMonth: fresh.dayOfMonth,
      nextRemindAt: fresh.nextRemindAt ? new Date(fresh.nextRemindAt) : null,
    });

    await step.run("update-next-remind-at", () =>
      prisma.reminder.update({
        where: { id: fresh.id },
        data: {
          nextRemindAt,
          isActive: nextRemindAt !== null,
        },
      }),
    );

    // 7. Se há próxima ocorrência, dispara novo evento para o job se reagendar
    if (nextRemindAt) {
      await step.run("schedule-next", () =>
        inngest.send({
          name: "reminder/created",
          data: { reminderId: fresh.id },
        }),
      );
    }

    return { sent, nextRemindAt };
  },
);
