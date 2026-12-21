import "server-only";

import prisma from "@/lib/prisma";
import type {
  AgendaClientMessageKind,
  AppointmentMessageStatus,
} from "@/generated/prisma/client";
import { getLocalDayRange } from "@/features/agenda/server/client-messages/time";
import { noticeFireAt } from "@/features/payment/server/dunning/schedule";
import { PENDING_ENTRY_STATUSES } from "@/features/payment/server/entries/entry-include";

// Agenda de envios dos Lembretes (spec 0187): junta, só para leitura, o que sai para o cliente
// em cada sistema que já existe. Nenhum envio é feito ou marcado aqui.

export type SendScheduleScope = "today" | "next7" | "sent" | "failed";
export type SendSource =
  | "agenda"
  | "followUp"
  | "chat"
  | "reminder"
  | "payment";
export type SendStatus =
  | "scheduled"
  | "sending"
  | "sent"
  | "delivered"
  | "read"
  | "failed"
  | "skipped";

export interface SendScheduleItem {
  key: string;
  source: SendSource;
  at: Date;
  status: SendStatus;
  clientName: string;
  title: string;
  detail: string | null;
  leadId: string | null;
  /** Só mensagens da agenda: id para o "Enviar agora". */
  appointmentMessageId: string | null;
  /** Só lembretes personalizados (spec 0188): id da ocorrência para o "Enviar agora". */
  reminderOccurrenceId?: string | null;
}

const MAX_PER_SOURCE = 100;
const DAY_MS = 24 * 60 * 60 * 1000;
const HISTORY_DAYS = 7;
const OVERDUE_AFTER_MS = 10 * 60 * 1000;

const AGENDA_KIND_LABELS: Record<AgendaClientMessageKind, string> = {
  BOOKED: "Agendamento confirmado",
  CONFIRMATION: "Pedido de confirmação",
  REMINDER: "Lembrete do horário",
  RESCHEDULED: "Remarcação",
  CANCELLED: "Cancelamento",
};

const AGENDA_STATUS: Record<AppointmentMessageStatus, SendStatus> = {
  SCHEDULED: "scheduled",
  SENDING: "sending",
  SENT: "sent",
  DELIVERED: "delivered",
  READ: "read",
  FAILED: "failed",
  SKIPPED: "skipped",
};

interface ScopeWindow {
  scope: SendScheduleScope;
  now: Date;
  from: Date;
  to: Date;
}

function buildWindow(scope: SendScheduleScope, now: Date): ScopeWindow {
  const today = getLocalDayRange(now);
  if (scope === "today")
    return { scope, now, from: today.start, to: today.end };
  if (scope === "next7")
    return {
      scope,
      now,
      from: now,
      to: new Date(now.getTime() + HISTORY_DAYS * DAY_MS),
    };
  return {
    scope,
    now,
    from: new Date(now.getTime() - HISTORY_DAYS * DAY_MS),
    to: now,
  };
}

async function loadAgendaSends(
  organizationId: string,
  window: ScopeWindow,
): Promise<SendScheduleItem[]> {
  const sentStatuses: AppointmentMessageStatus[] = [
    "SENT",
    "DELIVERED",
    "READ",
  ];
  const where =
    window.scope === "today"
      ? { scheduledFor: { gte: window.from, lt: window.to } }
      : window.scope === "next7"
        ? {
            status: "SCHEDULED" as AppointmentMessageStatus,
            scheduledFor: { gte: window.from, lt: window.to },
          }
        : window.scope === "sent"
          ? { status: { in: sentStatuses }, sentAt: { gte: window.from } }
          : {
              OR: [
                {
                  status: "FAILED" as AppointmentMessageStatus,
                  updatedAt: { gte: window.from },
                },
                {
                  status: "SCHEDULED" as AppointmentMessageStatus,
                  scheduledFor: {
                    lt: new Date(window.now.getTime() - OVERDUE_AFTER_MS),
                  },
                  appointment: { startsAt: { gt: window.now } },
                },
              ],
            };
  const rows = await prisma.appointmentMessage.findMany({
    where: { organizationId, ...where },
    orderBy: { scheduledFor: "asc" },
    take: MAX_PER_SOURCE,
    select: {
      id: true,
      kind: true,
      status: true,
      scheduledFor: true,
      sentAt: true,
      reason: true,
      appointment: {
        select: {
          lead: { select: { id: true, name: true } },
          agenda: { select: { name: true } },
        },
      },
    },
  });
  return rows.map((row) => ({
    key: `agenda-${row.id}`,
    source: "agenda",
    at: window.scope === "sent" && row.sentAt ? row.sentAt : row.scheduledFor,
    status: AGENDA_STATUS[row.status],
    clientName: row.appointment.lead?.name ?? "Cliente sem cadastro",
    title: AGENDA_KIND_LABELS[row.kind],
    detail: row.reason ?? `Agenda "${row.appointment.agenda.name}"`,
    leadId: row.appointment.lead?.id ?? null,
    appointmentMessageId: row.id,
  }));
}

async function loadFollowUpSends(
  organizationId: string,
  window: ScopeWindow,
): Promise<SendScheduleItem[]> {
  const isHistory = window.scope === "sent" || window.scope === "failed";
  const where =
    window.scope === "sent"
      ? { lastFiredAt: { gte: window.from } }
      : window.scope === "failed"
        ? { lastError: { not: null }, updatedAt: { gte: window.from } }
        : {
            isActive: true,
            nextRunAt: {
              gte: window.scope === "today" ? window.from : window.now,
              lt: window.to,
            },
          };
  const rows = await prisma.leadTrigger.findMany({
    where: { organizationId, ...where },
    orderBy: isHistory ? { updatedAt: "desc" } : { nextRunAt: "asc" },
    take: MAX_PER_SOURCE,
    select: {
      id: true,
      title: true,
      nextRunAt: true,
      lastFiredAt: true,
      lastError: true,
      updatedAt: true,
      lead: { select: { id: true, name: true } },
    },
  });
  return rows.map((row) => {
    const isFailed = window.scope === "failed";
    const at = isFailed
      ? row.updatedAt
      : window.scope === "sent"
        ? (row.lastFiredAt ?? row.updatedAt)
        : (row.nextRunAt ?? row.updatedAt);
    return {
      key: `followUp-${row.id}-${window.scope}`,
      source: "followUp",
      at,
      status: isFailed
        ? "failed"
        : window.scope === "sent"
          ? "sent"
          : "scheduled",
      clientName: row.lead.name,
      title: row.title,
      detail: isFailed ? row.lastError : null,
      leadId: row.lead.id,
      appointmentMessageId: null,
    };
  });
}

async function loadChatSends(
  organizationId: string,
  window: ScopeWindow,
): Promise<SendScheduleItem[]> {
  // Reminder não tem organizationId: a empresa vem pelo funil do lembrete ou do lead.
  const inOrganization = {
    OR: [
      { tracking: { organizationId } },
      { lead: { tracking: { organizationId } } },
      { conversation: { tracking: { organizationId } } },
    ],
    recipientPhones: { isEmpty: true },
  };
  if (window.scope === "failed") return [];
  if (window.scope === "sent") {
    const occurrences = await prisma.reminderOccurrence.findMany({
      where: {
        sent: true,
        sentAt: { gte: window.from },
        recipientPhone: null,
        reminder: inOrganization,
      },
      orderBy: { sentAt: "desc" },
      take: MAX_PER_SOURCE,
      select: {
        id: true,
        sentAt: true,
        scheduledAt: true,
        reminder: {
          select: { message: true, lead: { select: { id: true, name: true } } },
        },
      },
    });
    return occurrences.map((occurrence) => ({
      key: `chat-occurrence-${occurrence.id}`,
      source: "chat",
      at: occurrence.sentAt ?? occurrence.scheduledAt,
      status: "sent",
      clientName: occurrence.reminder.lead?.name ?? "Equipe",
      title: occurrence.reminder.message,
      detail: null,
      leadId: occurrence.reminder.lead?.id ?? null,
      appointmentMessageId: null,
    }));
  }
  const reminders = await prisma.reminder.findMany({
    where: {
      ...inOrganization,
      isActive: true,
      nextRemindAt: {
        gte: window.scope === "today" ? window.from : window.now,
        lt: window.to,
      },
    },
    orderBy: { nextRemindAt: "asc" },
    take: MAX_PER_SOURCE,
    select: {
      id: true,
      message: true,
      nextRemindAt: true,
      lead: { select: { id: true, name: true } },
    },
  });
  return reminders.map((reminder) => ({
    key: `chat-${reminder.id}`,
    source: "chat",
    at: reminder.nextRemindAt ?? window.now,
    status: "scheduled",
    clientName: reminder.lead?.name ?? "Equipe",
    title: reminder.message,
    detail: null,
    leadId: reminder.lead?.id ?? null,
    appointmentMessageId: null,
  }));
}

const OCCURRENCE_STATUS: Record<string, SendStatus> = {
  SCHEDULED: "scheduled",
  SENDING: "sending",
  SENT: "sent",
  DELIVERED: "delivered",
  READ: "read",
  FAILED: "failed",
  SKIPPED: "skipped",
};

/** Lembretes personalizados do FlowAstro (spec 0188): uma ocorrência por destinatário, já com status. */
async function loadCustomReminderSends(
  organizationId: string,
  window: ScopeWindow,
): Promise<SendScheduleItem[]> {
  const where =
    window.scope === "today"
      ? { scheduledAt: { gte: window.from, lt: window.to } }
      : window.scope === "next7"
        ? {
            status: "SCHEDULED" as const,
            scheduledAt: { gte: window.from, lt: window.to },
          }
        : window.scope === "sent"
          ? {
              status: {
                in: ["SENT" as const, "DELIVERED" as const, "READ" as const],
              },
              sentAt: { gte: window.from },
            }
          : {
              OR: [
                { status: "FAILED" as const, updatedAt: { gte: window.from } },
                {
                  status: "SCHEDULED" as const,
                  scheduledAt: {
                    lt: new Date(window.now.getTime() - OVERDUE_AFTER_MS),
                    gte: window.from,
                  },
                },
              ],
            };
  const occurrences = await prisma.reminderOccurrence.findMany({
    where: {
      recipientPhone: { not: null },
      reminder: { organizationId },
      // Programada de lembrete desligado (por exemplo, pelo "Parar" da IA) não sai: não é atraso nem envio futuro.
      NOT: { status: "SCHEDULED", reminder: { isActive: false } },
      ...where,
    },
    orderBy: { scheduledAt: "asc" },
    take: MAX_PER_SOURCE,
    select: {
      id: true,
      status: true,
      scheduledAt: true,
      sentAt: true,
      reason: true,
      recipientName: true,
      recipientPhone: true,
      reminder: { select: { title: true, leadId: true } },
    },
  });
  return occurrences.map((occurrence) => ({
    key: `reminder-${occurrence.id}`,
    source: "reminder",
    at:
      window.scope === "sent" && occurrence.sentAt
        ? occurrence.sentAt
        : occurrence.scheduledAt,
    status: OCCURRENCE_STATUS[occurrence.status] ?? "scheduled",
    clientName:
      occurrence.recipientName || occurrence.recipientPhone || "Destinatário",
    title: occurrence.reminder.title ?? "Lembrete",
    detail: occurrence.reason,
    leadId: occurrence.reminder.leadId,
    appointmentMessageId: null,
    reminderOccurrenceId: occurrence.id,
  }));
}

function formatCents(amountInCents: number): string {
  return (amountInCents / 100).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
}

function describeOffset(daysOffset: number): string {
  if (daysOffset === 0) return "no vencimento";
  return daysOffset < 0 ? `D${daysOffset}` : `D+${daysOffset}`;
}

async function loadPaymentHistory(
  organizationId: string,
  window: ScopeWindow,
): Promise<SendScheduleItem[]> {
  const executions = await prisma.paymentDunningExecution.findMany({
    where: {
      entry: { organizationId },
      ...(window.scope === "failed"
        ? { status: "FAILED", updatedAt: { gte: window.from } }
        : window.scope === "sent"
          ? { status: "SENT", executedAt: { gte: window.from } }
          : { executedAt: { gte: window.from, lt: window.to } }),
    },
    orderBy: { updatedAt: "desc" },
    take: MAX_PER_SOURCE,
    select: {
      id: true,
      status: true,
      executedAt: true,
      updatedAt: true,
      readAt: true,
      deliveredAt: true,
      errorMessage: true,
      step: { select: { daysOffset: true } },
      entry: {
        select: {
          description: true,
          amount: true,
          lead: { select: { id: true, name: true } },
          contact: { select: { name: true } },
        },
      },
    },
  });
  return executions.map((execution) => ({
    key: `payment-${execution.id}`,
    source: "payment",
    at: execution.executedAt ?? execution.updatedAt,
    status:
      execution.status === "FAILED"
        ? "failed"
        : execution.status === "SKIPPED"
          ? "skipped"
          : execution.readAt
            ? "read"
            : execution.deliveredAt
              ? "delivered"
              : "sent",
    clientName:
      execution.entry.lead?.name ??
      execution.entry.contact?.name ??
      execution.entry.description,
    title: `Cobrança ${describeOffset(execution.step.daysOffset)} · ${formatCents(execution.entry.amount)}`,
    detail:
      execution.status === "FAILED"
        ? execution.errorMessage
        : execution.entry.description,
    leadId: execution.entry.lead?.id ?? null,
    appointmentMessageId: null,
  }));
}

/** Próximos avisos da régua: calculados como a varredura diária calcula, sem gravar nada. */
async function loadPaymentProjection(
  organizationId: string,
  window: ScopeWindow,
): Promise<SendScheduleItem[]> {
  const rules = await prisma.paymentDunningRule.findMany({
    where: { organizationId, isActive: true },
    select: {
      id: true,
      steps: {
        where: { enabled: true, channel: { not: "SMS" } },
        select: { id: true, daysOffset: true },
      },
    },
  });
  const stepsByRule = new Map(
    rules
      .filter((rule) => rule.steps.length > 0)
      .map((rule) => [rule.id, rule.steps]),
  );
  if (stepsByRule.size === 0) return [];
  const offsets = [...stepsByRule.values()]
    .flat()
    .map((step) => step.daysOffset);
  const entries = await prisma.paymentEntry.findMany({
    where: {
      organizationId,
      type: "RECEIVABLE",
      status: { in: [...PENDING_ENTRY_STATUSES] },
      dunningRuleId: { in: [...stepsByRule.keys()] },
      dueDate: {
        gte: new Date(
          window.from.getTime() - (Math.max(...offsets) + 1) * DAY_MS,
        ),
        lte: new Date(
          window.to.getTime() - (Math.min(...offsets) - 1) * DAY_MS,
        ),
      },
    },
    orderBy: { dueDate: "asc" },
    take: MAX_PER_SOURCE * 5,
    select: {
      id: true,
      description: true,
      amount: true,
      dueDate: true,
      dunningRuleId: true,
      dunningPausedUntil: true,
      lead: { select: { id: true, name: true } },
      contact: { select: { name: true } },
      dunningExecutions: {
        where: { status: { not: "FAILED" } },
        select: { stepId: true },
      },
    },
  });
  const items: SendScheduleItem[] = [];
  for (const entry of entries) {
    const steps = entry.dunningRuleId
      ? stepsByRule.get(entry.dunningRuleId)
      : undefined;
    if (!steps) continue;
    const handledStepIds = new Set(
      entry.dunningExecutions.map((execution) => execution.stepId),
    );
    for (const step of steps) {
      if (handledStepIds.has(step.id)) continue;
      const fireAt = noticeFireAt(entry.dueDate, step.daysOffset);
      const isInWindow =
        fireAt >= window.from && fireAt < window.to && fireAt >= window.now;
      const isPaused =
        entry.dunningPausedUntil !== null && entry.dunningPausedUntil > fireAt;
      if (!isInWindow || isPaused) continue;
      items.push({
        key: `payment-next-${entry.id}-${step.id}`,
        source: "payment",
        at: fireAt,
        status: "scheduled",
        clientName:
          entry.lead?.name ?? entry.contact?.name ?? entry.description,
        title: `Cobrança ${describeOffset(step.daysOffset)} · ${formatCents(entry.amount)}`,
        detail: entry.description,
        leadId: entry.lead?.id ?? null,
        appointmentMessageId: null,
      });
    }
  }
  return items.slice(0, MAX_PER_SOURCE);
}

async function loadPaymentSends(
  organizationId: string,
  window: ScopeWindow,
): Promise<SendScheduleItem[]> {
  if (window.scope === "next7")
    return loadPaymentProjection(organizationId, window);
  if (window.scope === "today") {
    const [history, projection] = await Promise.all([
      loadPaymentHistory(organizationId, window),
      loadPaymentProjection(organizationId, window),
    ]);
    return [...history, ...projection];
  }
  return loadPaymentHistory(organizationId, window);
}

export async function listSendSchedule(params: {
  organizationId: string;
  scope: SendScheduleScope;
  canSeePayments: boolean;
}) {
  const window = buildWindow(params.scope, new Date());
  const [agenda, followUps, chat, customReminders, payments] =
    await Promise.all([
      loadAgendaSends(params.organizationId, window),
      loadFollowUpSends(params.organizationId, window),
      loadChatSends(params.organizationId, window),
      loadCustomReminderSends(params.organizationId, window),
      params.canSeePayments
        ? loadPaymentSends(params.organizationId, window)
        : Promise.resolve([]),
    ]);
  const isNewestFirst = params.scope === "sent" || params.scope === "failed";
  const items = [
    ...agenda,
    ...followUps,
    ...chat,
    ...customReminders,
    ...payments,
  ].sort((first, second) =>
    isNewestFirst
      ? second.at.getTime() - first.at.getTime()
      : first.at.getTime() - second.at.getTime(),
  );
  return { items, canSeePayments: params.canSeePayments };
}

/** Agendas da empresa e quantas mensagens ao cliente cada uma tem ligadas. */
export async function listAgendaMessageSettings(organizationId: string) {
  const agendas = await prisma.agenda.findMany({
    where: { organizationId },
    orderBy: { name: "asc" },
    take: 200,
    select: {
      id: true,
      name: true,
      clientMessages: { where: { isEnabled: true }, select: { kind: true } },
    },
  });
  return agendas.map((agenda) => ({
    id: agenda.id,
    name: agenda.name,
    enabledKinds: agenda.clientMessages.map((message) => message.kind),
  }));
}
