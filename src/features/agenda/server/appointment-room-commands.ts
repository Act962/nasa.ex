import "server-only";
import { ORPCError } from "@orpc/server";
import prisma from "@/lib/prisma";
import { logActivity } from "@/features/admin/lib/activity-logger";
import { describeRoomConflict, findRoomConflict, requireOrgRoom, requireProcedureTagIds } from "./agenda-rooms";
import { presenceResetOnNewDay, runSerializable, viaMetadata, withVia, type ActorContext } from "./appointment-commands";
import { publishAgendaDayChange } from "../realtime/publish";

// Sala e procedimentos de um agendamento que já existe (spec 0192, RF-17, RF-19 e RF-20).

/** Escolher ou trocar a sala (spec 0192, RF-17 e RF-19). `roomId` nulo tira a sala. */
export async function setAgendaAppointmentRoom({
  organizationId,
  actor,
  via,
  appointmentId,
  roomId,
}: ActorContext & { appointmentId: string; roomId: string | null }) {
  const appointment = await prisma.appointment.findFirst({
    where: { id: appointmentId, agenda: { organizationId } },
    select: { id: true, title: true, startsAt: true, endsAt: true, status: true, roomId: true },
  });
  if (!appointment) throw new ORPCError("NOT_FOUND", { message: "Agendamento não encontrado" });
  if (appointment.status === "CANCELLED") throw new ORPCError("BAD_REQUEST", { message: "Agendamento cancelado não tem sala." });
  if (appointment.roomId === roomId) return prisma.appointment.findUniqueOrThrow({ where: { id: appointmentId } });
  const room = roomId ? await requireOrgRoom(organizationId, roomId) : null;

  const result = await runSerializable(async (tx) => {
    if (room) {
      const roomConflict = await findRoomConflict(tx, {
        roomId: room.id,
        startsAt: appointment.startsAt,
        endsAt: appointment.endsAt,
        excludeAppointmentId: appointmentId,
      });
      if (roomConflict) return { refusal: describeRoomConflict(roomConflict) };
    }
    return { updated: await tx.appointment.update({ where: { id: appointmentId }, data: { roomId: room?.id ?? null } }) };
  });
  if (!result) throw new ORPCError("BAD_REQUEST", { message: "Essa sala acabou de ser ocupada. Atualize a tela." });
  if ("refusal" in result) throw new ORPCError("BAD_REQUEST", { message: result.refusal });

  await logActivity({
    organizationId,
    userId: actor.id,
    userName: actor.name,
    userEmail: actor.email,
    userImage: actor.image,
    appSlug: "spacetime",
    action: "appointment.room_changed",
    actionLabel: withVia(
      room ? `Colocou o agendamento "${appointment.title ?? appointmentId}" na sala ${room.name}` : `Tirou a sala do agendamento "${appointment.title ?? appointmentId}"`,
      via,
    ),
    resourceId: appointmentId,
    metadata: { roomId: room?.id ?? null, roomName: room?.name ?? null, ...viaMetadata(via) },
  });

  await publishAgendaDayChange(organizationId, appointmentId);
  return result.updated;
}

const PATIENT_RESCHEDULE_ATTEMPTS = 3;

/**
 * Remarcação feita pela paciente (link público, IA do WhatsApp, Astro): se a sala estiver ocupada no horário novo,
 * o agendamento perde a sala em vez de a paciente ser recusada; a equipe escolhe outra depois (spec 0192, RF-19).
 * Agenda e sala são conferidas na mesma transação que grava (D-2a). `null` = horário ocupado.
 */
export async function reschedulePatientAppointment({
  appointmentId,
  startsAt,
  endsAt,
  status,
}: {
  appointmentId: string;
  startsAt: Date;
  endsAt: Date;
  status?: "CONFIRMED";
}) {
  for (let attempt = 0; attempt < PATIENT_RESCHEDULE_ATTEMPTS; attempt++) {
    const result = await runSerializable(async (tx) => {
      const appointment = await tx.appointment.findFirst({
        where: { id: appointmentId, status: { notIn: ["CANCELLED"] } },
        select: { agendaId: true, roomId: true, startsAt: true },
      });
      if (!appointment) return { updated: null };
      const agendaConflict = await tx.appointment.findFirst({
        where: {
          id: { not: appointmentId },
          agendaId: appointment.agendaId,
          status: { notIn: ["CANCELLED"] },
          startsAt: { lt: endsAt },
          endsAt: { gt: startsAt },
        },
        select: { id: true },
      });
      if (agendaConflict) return { updated: null };
      const roomConflict = appointment.roomId
        ? await findRoomConflict(tx, { roomId: appointment.roomId, startsAt, endsAt, excludeAppointmentId: appointmentId })
        : null;
      return {
        updated: await tx.appointment.update({
          where: { id: appointmentId },
          data: { startsAt, endsAt, ...presenceResetOnNewDay(appointment.startsAt, startsAt), ...(status ? { status } : {}), ...(roomConflict ? { roomId: null } : {}) },
        }),
      };
    });
    if (result) return result.updated;
  }
  return null;
}

/** Troca a lista de procedimentos do agendamento (spec 0192, RF-20). */
export async function setAgendaAppointmentProcedures({
  organizationId,
  actor,
  via,
  appointmentId,
  procedureTagIds,
}: ActorContext & { appointmentId: string; procedureTagIds: string[] }) {
  const appointment = await prisma.appointment.findFirst({
    where: { id: appointmentId, agenda: { organizationId } },
    select: { id: true, title: true },
  });
  if (!appointment) throw new ORPCError("NOT_FOUND", { message: "Agendamento não encontrado" });
  const tagIds = await requireProcedureTagIds(organizationId, procedureTagIds);

  await prisma.$transaction([
    prisma.appointmentProcedure.deleteMany({ where: { appointmentId, tagId: { notIn: tagIds } } }),
    prisma.appointmentProcedure.createMany({ data: tagIds.map((tagId) => ({ appointmentId, tagId })), skipDuplicates: true }),
  ]);

  await logActivity({
    organizationId,
    userId: actor.id,
    userName: actor.name,
    userEmail: actor.email,
    userImage: actor.image,
    appSlug: "spacetime",
    action: "appointment.procedures_changed",
    actionLabel: withVia(`Alterou os procedimentos do agendamento "${appointment.title ?? appointmentId}"`, via),
    resourceId: appointmentId,
    metadata: { procedureTagIds: tagIds, ...viaMetadata(via) },
  });

  return { appointmentId, procedureTagIds: tagIds };
}
