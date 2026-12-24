import "server-only";
import { ORPCError } from "@orpc/server";
import dayjs from "dayjs";
import timezone from "dayjs/plugin/timezone";
import utc from "dayjs/plugin/utc";
import type { MeetingType } from "@/generated/prisma/enums";
import prisma from "@/lib/prisma";
import { trackLeadEvent } from "@/lib/lead-journey/track";
import { NOTIF_TYPES } from "@/features/admin/lib/notification-service";
import { sendTeamNotice } from "@/features/workflows/lib/team-notice";
import { publishAgendaDayChange } from "../realtime/publish";
import { DEFAULT_AGENDA_TIMEZONE } from "./agenda-slots";
import { describeRoomConflict, findRoomConflict, getAgendaVocabulary, requireOrgRoom } from "./agenda-rooms";
import { runSerializable, type ActorContext } from "./appointment-commands";

dayjs.extend(utc);
dayjs.extend(timezone);

// Painel do dia (spec 0192, RF-1 a RF-9) e desfecho da consulta (RF-9a a RF-9c).

export type PresenceStep = "ARRIVED" | "IN_ROOM" | "IN_SERVICE";

const formatTime = (date: Date) => dayjs(date).tz(DEFAULT_AGENDA_TIMEZONE).format("HH:mm");
const formatDate = (date: Date) => dayjs(date).tz(DEFAULT_AGENDA_TIMEZONE).format("DD/MM/YYYY");

async function loadAppointment(organizationId: string, appointmentId: string) {
  const appointment = await prisma.appointment.findFirst({
    where: { id: appointmentId, agenda: { organizationId } },
    select: {
      id: true,
      status: true,
      startsAt: true,
      endsAt: true,
      leadId: true,
      roomId: true,
      arrivedAt: true,
      inRoomAt: true,
      inServiceAt: true,
      lead: { select: { name: true } },
      room: { select: { name: true } },
      agenda: { select: { id: true, name: true, trackingId: true, responsibles: { select: { userId: true } } } },
    },
  });
  if (!appointment) throw new ORPCError("NOT_FOUND", { message: "Agendamento não encontrado" });
  return appointment;
}

async function trackPresence(params: { leadId: string | null; actorId: string; appointmentId: string; step: string; summary: string }) {
  if (!params.leadId) return;
  await trackLeadEvent({
    leadId: params.leadId,
    kind: "appointment_presence",
    actorId: params.actorId,
    metadata: { appointmentId: params.appointmentId, step: params.step, summary: params.summary },
  }).catch((error: unknown) => console.warn("[agenda.presence] histórico do lead falhou", error));
}

/** "Fulana aguarda · Sala P2" para os responsáveis da agenda que ainda são da empresa (RF-4). */
async function notifyPatientReady(params: {
  organizationId: string;
  actorId: string;
  appointmentId: string;
  leadId: string | null;
  patientName: string;
  roomName: string | null;
  roomLabel: string;
  agenda: { name: string; responsibles: { userId: string }[] };
}) {
  const responsibleIds = params.agenda.responsibles.map((responsible) => responsible.userId).filter((userId) => userId !== params.actorId);
  if (responsibleIds.length === 0) return;
  const members = await prisma.member.findMany({
    where: { organizationId: params.organizationId, userId: { in: responsibleIds } },
    select: { userId: true },
  });
  const where = params.roomName ? `${params.roomLabel} ${params.roomName}` : params.roomLabel;
  await sendTeamNotice({
    organizationId: params.organizationId,
    recipientIds: members.map((member) => member.userId),
    type: NOTIF_TYPES.AGENDA_PATIENT_READY,
    appKey: "spacetime",
    title: `${params.patientName} aguarda · ${where}`,
    body: `${params.patientName} aguarda o atendimento em ${where} (${params.agenda.name}).`,
    actionUrl: params.leadId ? `/contatos/${params.leadId}` : "/agendas",
    metadata: { appointmentId: params.appointmentId },
    severity: "info",
    whatsApp: null,
    byEmail: false,
    logTag: "agenda.presence",
  }).catch((error: unknown) => console.warn("[agenda.presence] aviso ao responsável falhou", error));
}

/**
 * Chegou, Na sala e Em atendimento. Cada passo grava só se ainda está vazio: dois cliques ao mesmo tempo não mudam a hora.
 * "Na sala" sem chegada marca as duas juntas (D-3); pode trocar a sala por outra livre (RF-3).
 */
export async function markAppointmentPresence({
  organizationId,
  actor,
  appointmentId,
  step,
  roomId,
}: ActorContext & { appointmentId: string; step: PresenceStep; roomId?: string | null }) {
  const appointment = await loadAppointment(organizationId, appointmentId);
  if (appointment.status === "CANCELLED" || appointment.status === "NO_SHOW") {
    throw new ORPCError("BAD_REQUEST", { message: "Agendamento cancelado ou com falta não entra no painel." });
  }
  const now = new Date();

  if (step === "ARRIVED") {
    await prisma.appointment.updateMany({ where: { id: appointmentId, arrivedAt: null }, data: { arrivedAt: now, arrivedById: actor.id } });
    await trackPresence({ leadId: appointment.leadId, actorId: actor.id, appointmentId, step, summary: `Chegou à recepção às ${formatTime(now)}` });
  }

  if (step === "IN_ROOM") {
    const room = roomId ? await requireOrgRoom(organizationId, roomId) : null;
    const result = await runSerializable(async (tx) => {
      if (room && room.id !== appointment.roomId) {
        const roomConflict = await findRoomConflict(tx, {
          roomId: room.id,
          startsAt: appointment.startsAt,
          endsAt: appointment.endsAt,
          excludeAppointmentId: appointmentId,
        });
        if (roomConflict) return { refusal: describeRoomConflict(roomConflict) };
      }
      await tx.appointment.update({
        where: { id: appointmentId },
        data: {
          ...(room ? { roomId: room.id } : {}),
          ...(appointment.arrivedAt ? {} : { arrivedAt: now, arrivedById: actor.id }),
          ...(appointment.inRoomAt ? {} : { inRoomAt: now, inRoomById: actor.id }),
        },
      });
      return { ok: true as const };
    });
    if (!result) throw new ORPCError("BAD_REQUEST", { message: "Essa sala acabou de ser ocupada. Atualize a tela." });
    if ("refusal" in result) throw new ORPCError("BAD_REQUEST", { message: result.refusal });

    const roomName = room?.name ?? appointment.room?.name ?? null;
    const { roomLabel } = await getAgendaVocabulary(organizationId);
    const patientName = appointment.lead?.name ?? "Cliente";
    await trackPresence({
      leadId: appointment.leadId,
      actorId: actor.id,
      appointmentId,
      step,
      summary: `${roomName ? `${roomLabel} ${roomName}` : roomLabel} às ${formatTime(now)}`,
    });
    if (!appointment.inRoomAt) {
      await notifyPatientReady({
        organizationId,
        actorId: actor.id,
        appointmentId,
        leadId: appointment.leadId,
        patientName,
        roomName,
        roomLabel,
        agenda: appointment.agenda,
      });
    }
  }

  if (step === "IN_SERVICE") {
    await prisma.appointment.updateMany({
      where: { id: appointmentId, inServiceAt: null },
      data: { inServiceAt: now, ...(appointment.arrivedAt ? {} : { arrivedAt: now, arrivedById: actor.id }) },
    });
    await trackPresence({ leadId: appointment.leadId, actorId: actor.id, appointmentId, step, summary: `Em atendimento às ${formatTime(now)}` });
  }

  await publishAgendaDayChange(organizationId, appointmentId);
  return prisma.appointment.findUniqueOrThrow({ where: { id: appointmentId } });
}

/** Desfaz o último passo (RF-6): em atendimento → na sala → chegou. Só no dia da consulta, para corrigir clique errado. */
export async function undoAppointmentPresence({ organizationId, actor, appointmentId }: ActorContext & { appointmentId: string }) {
  const appointment = await loadAppointment(organizationId, appointmentId);
  const today = dayjs().tz(DEFAULT_AGENDA_TIMEZONE).format("YYYY-MM-DD");
  if (dayjs(appointment.startsAt).tz(DEFAULT_AGENDA_TIMEZONE).format("YYYY-MM-DD") !== today) {
    throw new ORPCError("BAD_REQUEST", { message: "Só dá para desfazer no dia do agendamento." });
  }

  const patch = appointment.inServiceAt
    ? { data: { inServiceAt: null }, summary: "Desfez: em atendimento" }
    : appointment.inRoomAt
      ? { data: { inRoomAt: null, inRoomById: null }, summary: `Desfez: no local do atendimento` }
      : appointment.arrivedAt
        ? { data: { arrivedAt: null, arrivedById: null }, summary: "Desfez: chegou" }
        : null;
  if (!patch) throw new ORPCError("BAD_REQUEST", { message: "Não há nada para desfazer." });

  await prisma.appointment.update({ where: { id: appointmentId }, data: patch.data });
  await trackPresence({ leadId: appointment.leadId, actorId: actor.id, appointmentId, step: "UNDO", summary: patch.summary });
  await publishAgendaDayChange(organizationId, appointmentId);
  return prisma.appointment.findUniqueOrThrow({ where: { id: appointmentId } });
}

export interface AppointmentOutcomeInput {
  nextReturnAt: Date | null;
  nextReturnMode: MeetingType | null;
  /** Agenda indicada; nulo = a mesma da consulta. */
  nextReturnAgendaId: string | null;
  isDischarge: boolean;
  outcomeNote: string | null;
}

/** Desfecho da consulta (RF-9a): retorno, alta ou indicação. Grava na consulta e no histórico do lead. */
export async function saveAppointmentOutcome({
  organizationId,
  actor,
  appointmentId,
  outcome,
}: ActorContext & { appointmentId: string; outcome: AppointmentOutcomeInput }) {
  const appointment = await loadAppointment(organizationId, appointmentId);
  if (appointment.status === "CANCELLED") throw new ORPCError("BAD_REQUEST", { message: "Agendamento cancelado não tem desfecho." });

  const indicatedAgenda =
    outcome.nextReturnAgendaId && outcome.nextReturnAgendaId !== appointment.agenda.id
      ? await prisma.agenda.findFirst({ where: { id: outcome.nextReturnAgendaId, organizationId }, select: { id: true, name: true } })
      : null;
  if (outcome.nextReturnAgendaId && outcome.nextReturnAgendaId !== appointment.agenda.id && !indicatedAgenda) {
    throw new ORPCError("BAD_REQUEST", { message: "Agenda indicada não encontrada." });
  }
  const note = outcome.outcomeNote?.trim() || null;
  const nextReturnAt = outcome.isDischarge ? null : outcome.nextReturnAt;

  const updated = await prisma.appointment.update({
    where: { id: appointmentId },
    data: {
      nextReturnAt,
      nextReturnMode: nextReturnAt ? outcome.nextReturnMode : null,
      nextReturnAgendaId: indicatedAgenda?.id ?? null,
      isDischarge: outcome.isDischarge,
      outcomeNote: note,
      outcomeById: actor.id,
      outcomeAt: new Date(),
    },
  });

  const parts = [
    outcome.isDischarge ? "Alta" : null,
    nextReturnAt ? `Próximo retorno: ${formatDate(nextReturnAt)}${outcome.nextReturnMode === "ONLINE" ? " (online)" : ""}` : null,
    indicatedAgenda ? `Indicação: ${indicatedAgenda.name}` : null,
    note ? `Obs.: ${note}` : null,
  ].filter(Boolean);
  if (appointment.leadId && parts.length > 0) {
    await trackLeadEvent({
      leadId: appointment.leadId,
      kind: "appointment_outcome",
      actorId: actor.id,
      metadata: { appointmentId, summary: parts.join(" · ") },
    }).catch((error: unknown) => console.warn("[agenda.outcome] histórico do lead falhou", error));
  }
  await publishAgendaDayChange(organizationId, appointmentId);
  return updated;
}
