// Leitura e gravação das mensagens ao cliente para as telas (spec 0185). Tudo filtrado pela empresa da sessão.
import "server-only";
import prisma from "@/lib/prisma";
import type { AgendaClientMessageKind, AppointmentMessageStatus } from "@/generated/prisma/enums";
import { parseAiCapabilities } from "@/features/tracking-chat-ai/lib/capabilities";
import { BEFORE_START_KINDS, CLIENT_MESSAGE_DEFINITIONS, CLIENT_MESSAGE_KINDS, OVERDUE_AFTER_MS } from "@/features/agenda/lib/client-messages";
import { deliverAppointmentMessage } from "./deliver";
import { getLocalDayRange } from "./time";

export class ClientMessageNotFoundError extends Error {}

const PAGE_SIZE = 50;

async function findOrgAgenda(organizationId: string, agendaId: string) {
  const agenda = await prisma.agenda.findFirst({
    where: { id: agendaId, organizationId },
    select: { id: true, trackingId: true, organizationId: true },
  });
  if (!agenda) throw new ClientMessageNotFoundError("Agenda não encontrada");
  return agenda;
}

export async function getAgendaClientMessages(params: { organizationId: string; agendaId: string }) {
  const agenda = await findOrgAgenda(params.organizationId, params.agendaId);
  const [saved, instance, aiSettings] = await Promise.all([
    prisma.agendaClientMessage.findMany({ where: { agendaId: agenda.id } }),
    prisma.whatsAppInstance.findUnique({ where: { trackingId: agenda.trackingId }, select: { provider: true, status: true } }),
    prisma.aiSettings.findUnique({ where: { trackingId: agenda.trackingId }, select: { capabilities: true } }),
  ]);

  const messages = CLIENT_MESSAGE_KINDS.map((kind) => {
    const definition = CLIENT_MESSAGE_DEFINITIONS[kind];
    const row = saved.find((message) => message.kind === kind);
    return {
      kind,
      isEnabled: row?.isEnabled ?? false,
      minutesBefore: row?.minutesBefore ?? definition.defaultMinutesBefore,
      text: row?.text ?? definition.defaultText,
      templateName: row?.templateName ?? null,
      templateLanguage: row?.templateLanguage ?? null,
      templateParams: row?.templateParams ?? [],
    };
  });

  const isOfficial = instance?.provider === "META_CLOUD";
  return {
    trackingId: agenda.trackingId,
    messages,
    whatsapp: instance ? { isOfficial, isConnected: isOfficial || instance.status === "CONNECTED" } : null,
    isAiReminderEnabled: aiSettings ? parseAiCapabilities(aiSettings.capabilities).reminder.isEnabled : false,
  };
}

export async function saveAgendaClientMessage(params: {
  organizationId: string;
  agendaId: string;
  kind: AgendaClientMessageKind;
  isEnabled: boolean;
  minutesBefore: number | null;
  text: string;
  templateName: string | null;
  templateLanguage: string | null;
  templateParams: string[];
}) {
  const agenda = await findOrgAgenda(params.organizationId, params.agendaId);
  const isBeforeStart = BEFORE_START_KINDS.includes(params.kind);
  const minutesBefore = isBeforeStart ? (params.minutesBefore ?? CLIENT_MESSAGE_DEFINITIONS[params.kind].defaultMinutesBefore) : null;
  const hasTemplate = Boolean(params.templateName && params.templateLanguage);
  const data = {
    isEnabled: params.isEnabled,
    minutesBefore,
    text: params.text,
    templateName: hasTemplate ? params.templateName : null,
    templateLanguage: hasTemplate ? params.templateLanguage : null,
    templateParams: hasTemplate ? params.templateParams : [],
  };
  return prisma.agendaClientMessage.upsert({
    where: { agendaId_kind: { agendaId: agenda.id, kind: params.kind } },
    create: { agendaId: agenda.id, organizationId: agenda.organizationId, kind: params.kind, ...data },
    update: data,
  });
}

export type AppointmentMessageScope = "today" | "upcoming" | "failed";

export async function listAppointmentMessages(params: {
  organizationId: string;
  scope?: AppointmentMessageScope;
  appointmentId?: string;
  cursor?: string;
}) {
  const now = new Date();
  const today = getLocalDayRange(now);
  // Programada que não saiu na hora e o atendimento ainda vai acontecer: conta como problema.
  const overdueFilter = {
    status: { in: ["SCHEDULED", "SENDING"] as AppointmentMessageStatus[] },
    scheduledFor: { lt: new Date(now.getTime() - OVERDUE_AFTER_MS) },
    appointment: { startsAt: { gt: now } },
  };
  const scopeFilter = params.appointmentId
    ? { appointmentId: params.appointmentId }
    : params.scope === "upcoming"
      ? { status: "SCHEDULED" as AppointmentMessageStatus, scheduledFor: { gte: today.end } }
      : params.scope === "failed"
        ? { OR: [{ status: "FAILED" as AppointmentMessageStatus }, overdueFilter] }
        : { scheduledFor: { gte: today.start, lt: today.end } };

  const [rows, failedTodayCount] = await Promise.all([
    prisma.appointmentMessage.findMany({
      where: { organizationId: params.organizationId, ...scopeFilter },
      orderBy: [{ scheduledFor: params.scope === "failed" ? "desc" : "asc" }, { id: "asc" }],
      take: PAGE_SIZE + 1,
      ...(params.cursor ? { cursor: { id: params.cursor }, skip: 1 } : {}),
      select: {
        id: true,
        kind: true,
        status: true,
        scheduledFor: true,
        sentAt: true,
        deliveredAt: true,
        readAt: true,
        reason: true,
        body: true,
        channel: true,
        appointment: {
          select: { id: true, startsAt: true, lead: { select: { id: true, name: true } }, agenda: { select: { id: true, name: true } } },
        },
      },
    }),
    prisma.appointmentMessage.count({
      where: {
        organizationId: params.organizationId,
        OR: [{ status: "FAILED", scheduledFor: { gte: today.start, lt: today.end } }, overdueFilter],
      },
    }),
  ]);

  const hasMore = rows.length > PAGE_SIZE;
  const items = hasMore ? rows.slice(0, PAGE_SIZE) : rows;
  return { items, nextCursor: hasMore ? items[items.length - 1]?.id ?? null : null, failedTodayCount };
}

export class ClientMessageNotSendableError extends Error {}

/** "Enviar agora" / "Reenviar": manda direto, sem esperar o Inngest. A trava do envio impede mandar duas vezes. */
export async function sendAppointmentMessageNow(params: { organizationId: string; appointmentMessageId: string }) {
  const row = await prisma.appointmentMessage.findFirst({
    where: { id: params.appointmentMessageId, organizationId: params.organizationId },
    select: { id: true, status: true, updatedAt: true },
  });
  if (!row) throw new ClientMessageNotFoundError("Mensagem não encontrada");
  // Envio que parou no meio (processo caiu depois da trava) há mais que o tempo de atraso: volta para a fila.
  const isStuckSending = row.status === "SENDING" && row.updatedAt.getTime() < Date.now() - OVERDUE_AFTER_MS;
  if (row.status === "FAILED" || isStuckSending) {
    await prisma.appointmentMessage.updateMany({
      where: { id: row.id, status: row.status, updatedAt: row.updatedAt },
      data: { status: "SCHEDULED", reason: null, attempts: { increment: 1 } },
    });
  } else if (row.status === "SENDING") {
    throw new ClientMessageNotSendableError("Esta mensagem está sendo enviada agora.");
  } else if (row.status !== "SCHEDULED") {
    throw new ClientMessageNotSendableError("Esta mensagem já saiu ou foi descartada.");
  }

  const outcome = await deliverAppointmentMessage(row.id);
  const updated = await prisma.appointmentMessage.findUniqueOrThrow({ where: { id: row.id }, select: { status: true, reason: true } });
  return { outcome, status: updated.status, reason: updated.reason };
}
