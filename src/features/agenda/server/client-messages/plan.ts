// Programa as mensagens ao cliente de um agendamento a cada mudança (spec 0185, D-2). Roda fora de transação.
import "server-only";
import prisma from "@/lib/prisma";
import { inngest } from "@/inngest/client";
import type { Prisma } from "@/generated/prisma/client";
import type { AgendaClientMessageKind } from "@/generated/prisma/enums";
import { DEFAULT_AGENDA_TIMEZONE } from "@/features/agenda/server/agenda-slots";
import { BEFORE_START_KINDS, OVERDUE_AFTER_MS } from "@/features/agenda/lib/client-messages";
import { getLocalParts, getTimeZoneOffsetMs, localTimeToDate } from "./time";

export const CLIENT_MESSAGE_SEND_EVENT = "agenda/client-message.send";
export interface ClientMessageSendEventData {
  appointmentMessageId: string;
  /** Quantas vezes a espera já passou para uma execução nova (mensagem a mais de ~1 ano). */
  continuation?: number;
}

type PlannedChange = "scheduled" | "rescheduled" | "agenda_changed" | "cancelled" | "deleted" | "done";

const HOUR_MS = 60 * 60_000;
/** CB-1: marcado depois do momento da mensagem, ainda sai se faltar mais que isto para o horário. */
const LATE_BOOKING_MIN_LEAD_MS = 2 * HOUR_MS;
const QUIET_START_HOUR = 21;
const QUIET_END_HOUR = 8;
const QUIET_FALLBACK_HOUR = 20;

const IMMEDIATE_KIND_BY_CHANGE: Partial<Record<PlannedChange, AgendaClientMessageKind>> = {
  scheduled: "BOOKED",
  rescheduled: "RESCHEDULED",
  cancelled: "CANCELLED",
};

export function toEventId(appointmentMessageId: string, attempts: number): string {
  return `agenda-client-message-${appointmentMessageId}-${attempts}`;
}

/** CB-2: nada sai entre 21:00 e 08:00 no fuso da agenda; antecipa para as 20:00 da véspera (ou do mesmo dia). */
export function moveOutOfQuietHours(sendAt: Date, timeZone = DEFAULT_AGENDA_TIMEZONE): Date {
  const local = getLocalParts(sendAt, timeZone);
  const isQuiet = local.hour >= QUIET_START_HOUR || local.hour < QUIET_END_HOUR;
  if (!isQuiet) return sendAt;
  const dayShift = local.hour < QUIET_END_HOUR ? -1 : 0;
  return localTimeToDate({ ...local, day: local.day + dayShift, hour: QUIET_FALLBACK_HOUR, minute: 0, second: 0 }, getTimeZoneOffsetMs(sendAt, timeZone));
}

const ALREADY_CONFIRMED_REASON = "Agendamento já confirmado";

type PlannedRow = { kind: AgendaClientMessageKind; scheduledFor: Date; skipReason: string | null };

function planBeforeStart(params: {
  kind: AgendaClientMessageKind;
  minutesBefore: number;
  startsAt: Date;
  now: Date;
  isImmediateMessageSent: boolean;
}): PlannedRow {
  const { kind, startsAt, now } = params;
  const ideal = moveOutOfQuietHours(new Date(startsAt.getTime() - params.minutesBefore * 60_000));
  if (ideal.getTime() > now.getTime()) return { kind, scheduledFor: ideal, skipReason: null };
  // A mensagem de "agendou"/"remarcou" que sai agora já traz dia e hora: não manda outra junto.
  if (params.isImmediateMessageSent) return { kind, scheduledFor: now, skipReason: "Já avisado na mensagem do agendamento" };
  const hasTimeLeft = startsAt.getTime() - now.getTime() > LATE_BOOKING_MIN_LEAD_MS;
  return { kind, scheduledFor: now, skipReason: hasTimeLeft ? null : "Marcado em cima da hora" };
}

async function skipPendingMessages(appointmentId: string, reason: string): Promise<void> {
  await prisma.appointmentMessage.updateMany({
    where: { appointmentId, status: "SCHEDULED" },
    data: { status: "SKIPPED", reason },
  });
}

/**
 * Alguém confirmou a presença: o pedido de confirmação não sai mais. O status não serve para decidir isso no envio,
 * porque o agendamento feito pela equipe, pela IA ou remarcado pelo cliente já nasce CONFIRMED.
 * Inclui a que falhou e a que parou no meio do envio, que ainda poderiam ser reenviadas.
 */
export async function skipPendingConfirmation(tx: Prisma.TransactionClient, appointmentId: string): Promise<void> {
  await tx.appointmentMessage.updateMany({
    where: {
      appointmentId,
      kind: "CONFIRMATION",
      OR: [{ status: { in: ["SCHEDULED", "FAILED"] } }, { status: "SENDING", updatedAt: { lt: new Date(Date.now() - OVERDUE_AFTER_MS) } }],
    },
    data: { status: "SKIPPED", reason: ALREADY_CONFIRMED_REASON },
  });
}

export async function planAppointmentMessages(params: { appointmentId: string; change: PlannedChange }): Promise<void> {
  if (params.change === "deleted" || params.change === "done") return;
  if (params.change === "rescheduled") await skipPendingMessages(params.appointmentId, "Agendamento remarcado");
  if (params.change === "agenda_changed") await skipPendingMessages(params.appointmentId, "Passou para outra agenda");
  if (params.change === "cancelled") await skipPendingMessages(params.appointmentId, "Agendamento cancelado");

  const appointment = await prisma.appointment.findUnique({
    where: { id: params.appointmentId },
    select: {
      id: true,
      startsAt: true,
      lead: { select: { phone: true } },
      agenda: {
        select: {
          organizationId: true,
          clientMessages: { where: { isEnabled: true }, select: { kind: true, minutesBefore: true } },
        },
      },
    },
  });
  if (!appointment?.lead?.phone) return;
  const enabledMessages = appointment.agenda.clientMessages;
  if (enabledMessages.length === 0) return;

  const now = new Date();
  let planned: PlannedRow[] = [];
  const immediateKind = IMMEDIATE_KIND_BY_CHANGE[params.change];
  const isImmediateMessageSent = Boolean(immediateKind && enabledMessages.some((message) => message.kind === immediateKind));
  if (immediateKind && isImmediateMessageSent) {
    planned.push({ kind: immediateKind, scheduledFor: now, skipReason: null });
  }
  if (params.change !== "cancelled") {
    for (const message of enabledMessages) {
      if (!BEFORE_START_KINDS.includes(message.kind) || !message.minutesBefore) continue;
      planned.push(
        planBeforeStart({ kind: message.kind, minutesBefore: message.minutesBefore, startsAt: appointment.startsAt, now, isImmediateMessageSent }),
      );
    }
  }
  if (params.change === "agenda_changed") {
    // O horário é o mesmo: lembrete que já saiu não sai de novo, e quem confirmou não recebe outro pedido.
    const lastConfirmation = await prisma.appointmentMessage.findFirst({
      where: { appointmentId: appointment.id, kind: "CONFIRMATION" },
      orderBy: { createdAt: "desc" },
      select: { reason: true },
    });
    const isConfirmed = lastConfirmation?.reason === ALREADY_CONFIRMED_REASON;
    planned = planned.filter((row) => row.scheduledFor.getTime() > now.getTime() && !(isConfirmed && row.kind === "CONFIRMATION"));
  }
  if (planned.length === 0) return;

  // Remarcar e voltar ao horário de antes recria a mesma chave: a linha "Não enviada" antiga sai para a nova entrar.
  await prisma.appointmentMessage.deleteMany({
    where: {
      appointmentId: appointment.id,
      status: "SKIPPED",
      OR: planned.map((row) => ({ kind: row.kind, scheduledFor: row.scheduledFor })),
    },
  });

  await prisma.appointmentMessage.createMany({
    data: planned.map((row) => ({
      appointmentId: appointment.id,
      organizationId: appointment.agenda.organizationId,
      kind: row.kind,
      scheduledFor: row.scheduledFor,
      status: row.skipReason ? "SKIPPED" : "SCHEDULED",
      reason: row.skipReason,
    })),
    skipDuplicates: true,
  });

  const toSend = await prisma.appointmentMessage.findMany({
    where: {
      appointmentId: appointment.id,
      status: "SCHEDULED",
      OR: planned.filter((row) => !row.skipReason).map((row) => ({ kind: row.kind, scheduledFor: row.scheduledFor })),
    },
    select: { id: true, attempts: true },
  });
  if (toSend.length === 0) return;
  await inngest.send(
    toSend.map((row) => ({
      id: toEventId(row.id, row.attempts),
      name: CLIENT_MESSAGE_SEND_EVENT,
      data: { appointmentMessageId: row.id } satisfies ClientMessageSendEventData,
    })),
  );
}
