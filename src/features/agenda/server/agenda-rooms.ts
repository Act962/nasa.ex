import "server-only";
import { ORPCError } from "@orpc/server";
import dayjs from "dayjs";
import timezone from "dayjs/plugin/timezone";
import utc from "dayjs/plugin/utc";
import type { Prisma } from "@/generated/prisma/client";
import prisma from "@/lib/prisma";
import { DEFAULT_AGENDA_TIMEZONE } from "./agenda-slots";

dayjs.extend(utc);
dayjs.extend(timezone);

// Salas da clínica e procedimentos do agendamento (spec 0192, RF-16 a RF-20).

export const DEFAULT_ROOM_LABEL = "Sala";
export const DEFAULT_ROOM_LABEL_PLURAL = "Salas";

/**
 * Os termos mudam de empresa para empresa: "Sala" ou "Consultório"; o grupo de etiquetas escolhido pela empresa vira a
 * lista de procedimentos (D-2b) e o nome dele é o rótulo na tela. Sem grupo escolhido, o agendamento não tem procedimentos.
 */
export async function getAgendaVocabulary(organizationId: string) {
  const organization = await prisma.organization.findUnique({
    where: { id: organizationId },
    select: { agendaRoomLabel: true, agendaRoomLabelPlural: true, agendaProcedureGroup: { select: { id: true, name: true } } },
  });
  return {
    roomLabel: organization?.agendaRoomLabel?.trim() || DEFAULT_ROOM_LABEL,
    roomLabelPlural: organization?.agendaRoomLabelPlural?.trim() || DEFAULT_ROOM_LABEL_PLURAL,
    procedureGroupId: organization?.agendaProcedureGroup?.id ?? null,
    procedureLabel: organization?.agendaProcedureGroup?.name ?? null,
  };
}

type RoomReader = Pick<Prisma.TransactionClient, "appointment">;

export interface RoomConflict {
  roomName: string;
  startsAt: Date;
  endsAt: Date;
  leadName: string | null;
  agendaName: string;
}

/** Agendamento não cancelado na mesma sala com horário que se sobrepõe (RF-17). */
export async function findRoomConflict(
  client: RoomReader,
  params: { roomId: string; startsAt: Date; endsAt: Date; excludeAppointmentId?: string },
): Promise<RoomConflict | null> {
  const conflict = await client.appointment.findFirst({
    where: {
      roomId: params.roomId,
      status: { notIn: ["CANCELLED"] },
      startsAt: { lt: params.endsAt },
      endsAt: { gt: params.startsAt },
      ...(params.excludeAppointmentId ? { id: { not: params.excludeAppointmentId } } : {}),
    },
    orderBy: { startsAt: "asc" },
    select: {
      startsAt: true,
      endsAt: true,
      room: { select: { name: true } },
      lead: { select: { name: true } },
      agenda: { select: { name: true } },
    },
  });
  if (!conflict) return null;
  return {
    roomName: conflict.room?.name ?? "",
    startsAt: conflict.startsAt,
    endsAt: conflict.endsAt,
    leadName: conflict.lead?.name ?? null,
    agendaName: conflict.agenda.name,
  };
}

/** "C1 ocupada das 14:00 às 14:30 por Fulana, Dr. Edson" */
export function describeRoomConflict(conflict: RoomConflict): string {
  const formatTime = (date: Date) => dayjs(date).tz(DEFAULT_AGENDA_TIMEZONE).format("HH:mm");
  const who = [conflict.leadName, conflict.agendaName].filter(Boolean).join(", ");
  return `${conflict.roomName} ocupada das ${formatTime(conflict.startsAt)} às ${formatTime(conflict.endsAt)}${who ? ` por ${who}` : ""}.`;
}

/** Sala ativa da empresa; sem ela, recusa (um id de outra empresa não passa). */
export async function requireOrgRoom(organizationId: string, roomId: string) {
  const room = await prisma.agendaRoom.findFirst({ where: { id: roomId, organizationId, isActive: true }, select: { id: true, name: true } });
  if (!room) throw new ORPCError("BAD_REQUEST", { message: "Local não encontrado ou desativado." });
  return room;
}

/** Só etiquetas da empresa, não arquivadas, do grupo escolhido como procedimentos; ids repetidos ou de fora são recusados. */
export async function requireProcedureTagIds(organizationId: string, tagIds: string[]): Promise<string[]> {
  const uniqueIds = [...new Set(tagIds)];
  if (uniqueIds.length === 0) return [];
  const { procedureGroupId } = await getAgendaVocabulary(organizationId);
  if (!procedureGroupId) throw new ORPCError("BAD_REQUEST", { message: "Procedimento inválido." });
  const found = await prisma.tag.findMany({
    where: { id: { in: uniqueIds }, organizationId, archivedAt: null, tagGroupId: procedureGroupId },
    select: { id: true },
  });
  if (found.length !== uniqueIds.length) throw new ORPCError("BAD_REQUEST", { message: "Procedimento inválido." });
  return uniqueIds;
}

export async function listProcedureTags(organizationId: string) {
  const { procedureGroupId } = await getAgendaVocabulary(organizationId);
  if (!procedureGroupId) return [];
  return prisma.tag.findMany({
    where: { organizationId, archivedAt: null, tagGroupId: procedureGroupId },
    orderBy: { name: "asc" },
    select: { id: true, name: true, color: true },
  });
}

/** Salas da empresa; com período, diz quais estão ocupadas nele (RF-18). */
export async function listOrgRooms(
  organizationId: string,
  options: { includeInactive?: boolean; period?: { startsAt: Date; endsAt: Date; excludeAppointmentId?: string } } = {},
) {
  const rooms = await prisma.agendaRoom.findMany({
    where: { organizationId, ...(options.includeInactive ? {} : { isActive: true }) },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    select: { id: true, name: true, isActive: true, sortOrder: true },
  });
  if (!options.period || rooms.length === 0) return rooms.map((room) => ({ ...room, busy: null }));

  const { startsAt, endsAt, excludeAppointmentId } = options.period;
  const busyAppointments = await prisma.appointment.findMany({
    where: {
      roomId: { in: rooms.map((room) => room.id) },
      status: { notIn: ["CANCELLED"] },
      startsAt: { lt: endsAt },
      endsAt: { gt: startsAt },
      ...(excludeAppointmentId ? { id: { not: excludeAppointmentId } } : {}),
    },
    orderBy: { startsAt: "asc" },
    select: { roomId: true, startsAt: true, endsAt: true, lead: { select: { name: true } }, agenda: { select: { name: true } } },
  });
  const busyByRoom = new Map<string, string>();
  for (const appointment of busyAppointments) {
    const room = rooms.find((candidate) => candidate.id === appointment.roomId);
    if (!room || busyByRoom.has(room.id)) continue;
    busyByRoom.set(
      room.id,
      describeRoomConflict({
        roomName: room.name,
        startsAt: appointment.startsAt,
        endsAt: appointment.endsAt,
        leadName: appointment.lead?.name ?? null,
        agendaName: appointment.agenda.name,
      }),
    );
  }
  return rooms.map((room) => ({ ...room, busy: busyByRoom.get(room.id) ?? null }));
}

/**
 * Remarcação feita pela paciente (link público, IA do WhatsApp, Astro): se a sala estiver ocupada no horário novo,
 * o agendamento perde a sala em vez de a paciente ser recusada; a equipe escolhe outra depois (spec 0192, RF-19).
 */
export async function roomPatchAfterPatientReschedule(appointmentId: string, startsAt: Date, endsAt: Date): Promise<{ roomId?: null }> {
  const appointment = await prisma.appointment.findUnique({ where: { id: appointmentId }, select: { roomId: true } });
  if (!appointment?.roomId) return {};
  const conflict = await findRoomConflict(prisma, { roomId: appointment.roomId, startsAt, endsAt, excludeAppointmentId: appointmentId });
  return conflict ? { roomId: null } : {};
}
