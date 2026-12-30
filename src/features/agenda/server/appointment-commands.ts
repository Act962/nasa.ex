import "server-only";
import { ORPCError } from "@orpc/server";
import dayjs from "dayjs";
import timezone from "dayjs/plugin/timezone";
import utc from "dayjs/plugin/utc";
import { Prisma } from "@/generated/prisma/client";
import type { AppointmentStatus, MeetingType } from "@/generated/prisma/enums";
import prisma from "@/lib/prisma";
import { isSerializationConflict } from "@/lib/prisma-errors";
import { logActivity } from "@/features/admin/lib/activity-logger";
import { trackLeadEvent } from "@/lib/lead-journey/track";
import { recordAppointmentChange } from "@/features/org-defaults/lib/attendance/appointment";
import { chargeStarsByAction } from "@/features/stars/lib/charge-by-action";
import { addAgendaTags } from "./agenda-tags";
import { skipPendingConfirmation } from "./client-messages/plan";
import { leadPhoneVariants } from "@/utils/format-phone";
import { DEFAULT_AGENDA_TIMEZONE } from "./agenda-slots";
import { describeRoomConflict, findRoomConflict, requireOrgRoom, requireProcedureTagIds, type RoomConflict } from "./agenda-rooms";
import { publishAgendaDayChange } from "../realtime/publish";

dayjs.extend(utc);
dayjs.extend(timezone);

// Marcar, remarcar, cancelar, concluir e editar (spec 0172): o núcleo de gravar compromisso é o mesmo para todos os caminhos de agendamento
// (tela, página pública, chat de agendamento, IA do WhatsApp, Astro, barra de comandos e MCP). Specs 0146 e 0147.

export interface AgendaActor {
  id: string;
  name: string;
  email: string;
  image?: string | null;
}

export interface ActorContext {
  organizationId: string;
  actor: AgendaActor;
  /** Nome da IA externa: entra no histórico de atividades. */
  via?: string;
}

export const withVia = (label: string, via?: string) => (via ? `${label} (via ${via})` : label);
export const viaMetadata = (via?: string) => (via ? { via } : {});

export interface CreateAgendaAppointmentInput {
  agendaId: string;
  /** "YYYY-MM-DD" */
  date: string;
  /** "HH:mm" */
  time: string;
  timeZone?: string;
  name: string;
  phone: string;
  email?: string;
  title?: string;
  notes?: string;
  meetingType?: "ONLINE" | "IN_PERSON";
  /** Lead que já existe na empresa (MCP). Sem ele, busca pelo telefone no funil da agenda ou cria. */
  leadId?: string;
  /** Sala da consulta (spec 0192, RF-16). */
  roomId?: string;
  /** Etiquetas do grupo escolhido como procedimentos (spec 0192, RF-20). */
  procedureTagIds?: string[];
}

/**
 * Lead do agendamento: o que já existe com esse telefone no funil da agenda (com ou sem o 9º dígito), ou um novo na
 * coluna configurada na agenda (ou na primeira). `leadData` completa o lead novo (ex.: UTM da página pública). As
 * etiquetas da agenda entram só depois de gravar o horário (`addAgendaTags`, spec 0166).
 */
export async function findOrCreateAgendaLead(
  agenda: { trackingId: string; statusId: string | null; tags: { id: string }[] },
  input: { name: string; phone: string; email?: string | null; leadData?: Partial<Prisma.LeadUncheckedCreateInput> },
) {
  const phoneVariants = leadPhoneVariants(input.phone);
  const existing = await prisma.lead.findFirst({
    where: { phone: { in: phoneVariants.length > 0 ? phoneVariants : [input.phone] }, trackingId: agenda.trackingId },
    orderBy: { createdAt: "asc" },
  });
  if (existing) return { lead: existing, isNewLead: false };

  let statusId = agenda.statusId;
  if (!statusId) {
    const firstStatus = await prisma.status.findFirst({ where: { trackingId: agenda.trackingId }, orderBy: { order: "asc" } });
    if (!firstStatus) throw new ORPCError("BAD_REQUEST", { message: "A trilha da agenda não possui status configurados." });
    statusId = firstStatus.id;
  }

  const lead = await prisma.lead.create({
    data: { name: input.name, phone: input.phone, email: input.email || null, trackingId: agenda.trackingId, statusId, source: "AGENDA", ...input.leadData },
  });
  return { lead, isNewLead: true };
}

export interface AgendaAppointmentData {
  agendaId: string;
  startsAt: Date;
  endsAt: Date;
  title: string;
  status: AppointmentStatus;
  leadId?: string | null;
  userId?: string | null;
  trackingId?: string | null;
  notes?: string | null;
  meetingType?: MeetingType;
  /** Já conferida como sala da empresa (`requireOrgRoom`). */
  roomId?: string | null;
  /** Já conferidos (`requireProcedureTagIds`). */
  procedureTagIds?: string[];
}

export type InsertAgendaAppointmentResult =
  | { ok: true; appointment: Prisma.AppointmentGetPayload<{ include: { agenda: { select: { name: true } } } }> }
  | { ok: false; conflict: { id: string; title: string | null; startsAt: Date } | null; roomConflict?: RoomConflict };

/**
 * Confere o horário e grava numa transação serializável: dois pedidos no mesmo instante não marcam o mesmo horário.
 * `conflict` nulo quer dizer que a transação concorrente venceu; quem chama trata como horário ocupado.
 */
export async function insertAgendaAppointment(data: AgendaAppointmentData): Promise<InsertAgendaAppointmentResult> {
  try {
    return await prisma.$transaction(
      async (tx) => {
        const conflict = await tx.appointment.findFirst({
          where: { agendaId: data.agendaId, startsAt: { lt: data.endsAt }, endsAt: { gt: data.startsAt }, status: { notIn: ["CANCELLED"] } },
          select: { id: true, title: true, startsAt: true },
        });
        if (conflict) return { ok: false as const, conflict };
        // Sala na mesma transação (spec 0192, D-2a): dois cliques ao mesmo tempo não marcam a mesma sala.
        if (data.roomId) {
          const roomConflict = await findRoomConflict(tx, { roomId: data.roomId, startsAt: data.startsAt, endsAt: data.endsAt });
          if (roomConflict) return { ok: false as const, conflict: null, roomConflict };
        }
        const appointment = await tx.appointment.create({
          data: {
            agendaId: data.agendaId,
            startsAt: data.startsAt,
            endsAt: data.endsAt,
            title: data.title,
            status: data.status,
            leadId: data.leadId ?? null,
            userId: data.userId ?? null,
            trackingId: data.trackingId ?? null,
            notes: data.notes ?? null,
            ...(data.meetingType ? { meetingType: data.meetingType } : {}),
            ...(data.roomId ? { roomId: data.roomId } : {}),
            ...(data.procedureTagIds?.length
              ? { procedures: { create: data.procedureTagIds.map((tagId) => ({ tagId })) } }
              : {}),
          },
          include: { agenda: { select: { name: true } } },
        });
        return { ok: true as const, appointment };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
  } catch (error) {
    // Conflito na transação serializável: outro pedido gravou no mesmo horário.
    if (isSerializationConflict(error)) return { ok: false, conflict: null };
    throw error;
  }
}

export async function createAgendaAppointment({ organizationId, actor, via, input }: ActorContext & { input: CreateAgendaAppointmentInput }) {
  const agenda = await prisma.agenda.findFirst({
    where: { id: input.agendaId, organizationId, isActive: true },
    select: { id: true, name: true, slotDuration: true, trackingId: true, statusId: true, tags: { select: { id: true } } },
  });
  if (!agenda) throw new ORPCError("NOT_FOUND", { message: "Agenda não encontrada" });

  const startsAt = dayjs.tz(`${input.date} ${input.time}`, input.timeZone || DEFAULT_AGENDA_TIMEZONE);
  const endsAt = startsAt.add(agenda.slotDuration, "minute");
  const room = input.roomId ? await requireOrgRoom(organizationId, input.roomId) : null;
  const procedureTagIds = await requireProcedureTagIds(organizationId, input.procedureTagIds ?? []);

  const isTaken = await prisma.appointment.findFirst({
    where: { agendaId: agenda.id, startsAt: { lt: endsAt.toDate() }, endsAt: { gt: startsAt.toDate() }, status: { notIn: ["CANCELLED"] } },
    select: { id: true },
  });
  if (isTaken) throw new ORPCError("BAD_REQUEST", { message: "Este horário já está preenchido." });
  // Recusa antes de criar o lead; a conferência que vale é a da transação (insertAgendaAppointment).
  const roomTaken = room ? await findRoomConflict(prisma, { roomId: room.id, startsAt: startsAt.toDate(), endsAt: endsAt.toDate() }) : null;
  if (roomTaken) throw new ORPCError("BAD_REQUEST", { message: describeRoomConflict(roomTaken) });

  const lead = input.leadId
    ? await prisma.lead.findFirst({ where: { id: input.leadId, tracking: { organizationId } } })
    : (await findOrCreateAgendaLead(agenda, input)).lead;
  if (!lead) throw new ORPCError("NOT_FOUND", { message: "Lead não encontrado" });

  const inserted = await insertAgendaAppointment({
    agendaId: agenda.id,
    leadId: lead.id,
    userId: actor.id,
    startsAt: startsAt.toDate(),
    endsAt: endsAt.toDate(),
    title: input.title?.trim() || `Agendamento: ${input.name}`,
    notes: input.notes,
    status: "CONFIRMED",
    trackingId: agenda.trackingId,
    meetingType: input.meetingType,
    roomId: room?.id,
    procedureTagIds,
  });
  if (!inserted.ok) {
    throw new ORPCError("BAD_REQUEST", {
      message: inserted.roomConflict ? describeRoomConflict(inserted.roomConflict) : "Este horário já está preenchido.",
    });
  }
  const { appointment } = inserted;
  await addAgendaTags(lead.id, agenda.tags);

  await logActivity({
    organizationId,
    userId: actor.id,
    userName: actor.name,
    userEmail: actor.email,
    userImage: actor.image,
    appSlug: "spacetime",
    action: "appointment_create",
    actionLabel: withVia(`Criou agendamento para ${input.name} em ${input.date} às ${input.time} (${agenda.name})`, via),
    resource: input.name,
    resourceId: appointment.id,
    metadata: { agendaName: agenda.name, date: input.date, time: input.time, phone: input.phone, roomName: room?.name, ...viaMetadata(via) },
  });

  await chargeStarsByAction(organizationId, "appointment_create", {
    userId: actor.id,
    description: `Criou agendamento (${agenda.name})`,
    appSlug: "spacetime",
  });

  await recordAppointmentChange({ appointmentId: appointment.id, change: "scheduled", actorId: actor.id }).catch((error: unknown) =>
    console.warn("[agenda.createAdmin] atendimento do agendamento falhou", error),
  );

  return appointment;
}

/** Remarcou para outro dia: a presença marcada era do dia antigo (spec 0192, RF-1). */
export function presenceResetOnNewDay(previousStartsAt: Date, startsAt: Date) {
  const toDay = (date: Date) => dayjs(date).tz(DEFAULT_AGENDA_TIMEZONE).format("YYYY-MM-DD");
  if (toDay(previousStartsAt) === toDay(startsAt)) return {};
  return { arrivedAt: null, arrivedById: null, inRoomAt: null, inRoomById: null, inServiceAt: null };
}

export async function rescheduleAgendaAppointment({
  organizationId,
  actor,
  via,
  appointmentId,
  startsAt: newStart,
  endsAt: newEnd,
  roomId,
  agendaId,
}: ActorContext & {
  appointmentId: string;
  startsAt: Date;
  endsAt: Date;
  /** Ausente = mantém a sala; nulo = tira. */
  roomId?: string | null;
  /** Agenda de destino (troca de profissional): ausente mantém a atual. */
  agendaId?: string;
}) {
  const appointment = await prisma.appointment.findFirst({
    where: { id: appointmentId, agenda: { organizationId }, status: { notIn: ["CANCELLED"] } },
    select: { id: true, agendaId: true, endsAt: true, startsAt: true, roomId: true },
  });
  if (!appointment) throw new ORPCError("NOT_FOUND", { message: "Agendamento não encontrado" });
  const targetAgendaId = agendaId ?? appointment.agendaId;
  const isAgendaChanged = targetAgendaId !== appointment.agendaId;
  const newAgenda = isAgendaChanged
    ? await prisma.agenda.findFirst({ where: { id: targetAgendaId, organizationId }, select: { id: true, name: true } })
    : null;
  if (isAgendaChanged && !newAgenda) throw new ORPCError("NOT_FOUND", { message: "Agenda não encontrada" });
  const targetRoomId = roomId === undefined ? appointment.roomId : roomId;
  const isRoomChanged = targetRoomId !== appointment.roomId;
  const newRoom = isRoomChanged && targetRoomId ? await requireOrgRoom(organizationId, targetRoomId) : null;

  // Profissional e sala de destino conferidos na mesma transação serializável (spec 0192, D-2a).
  const result = await runSerializable(async (tx) => {
    const conflict = await tx.appointment.findFirst({
      where: { id: { not: appointmentId }, agendaId: targetAgendaId, status: { notIn: ["CANCELLED"] }, startsAt: { lt: newEnd }, endsAt: { gt: newStart } },
      select: { id: true },
    });
    if (conflict) return { refusal: isAgendaChanged ? `${newAgenda?.name ?? "Essa agenda"} já tem um agendamento neste horário.` : "Já existe um agendamento neste horário." };
    if (targetRoomId) {
      const roomConflict = await findRoomConflict(tx, { roomId: targetRoomId, startsAt: newStart, endsAt: newEnd, excludeAppointmentId: appointmentId });
      if (roomConflict) return { refusal: describeRoomConflict(roomConflict) };
    }
    return {
      updated: await tx.appointment.update({
        where: { id: appointmentId },
        data: {
          startsAt: newStart,
          endsAt: newEnd,
          ...presenceResetOnNewDay(appointment.startsAt, newStart),
          ...(isRoomChanged ? { roomId: targetRoomId } : {}),
          ...(isAgendaChanged ? { agendaId: targetAgendaId } : {}),
        },
      }),
    };
  });
  if (!result) throw new ORPCError("BAD_REQUEST", { message: "Esse horário acabou de ser ocupado. Atualize a tela." });
  if ("refusal" in result) throw new ORPCError("BAD_REQUEST", { message: result.refusal });
  const { updated } = result;

  const formatDateTime = (date: Date) =>
    date.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: DEFAULT_AGENDA_TIMEZONE });
  await logActivity({
    organizationId,
    userId: actor.id,
    userName: actor.name,
    userEmail: actor.email,
    userImage: actor.image,
    appSlug: "spacetime",
    action: "appointment.rescheduled",
    actionLabel: withVia(
      isAgendaChanged ? `Passou o agendamento para a agenda ${newAgenda?.name ?? ""}` : `Reagendou agendamento para ${formatDateTime(newStart)}`,
      via,
    ),
    resourceId: appointmentId,
    metadata: {
      oldStart: appointment.startsAt,
      newStart,
      newEnd,
      ...(isRoomChanged ? { roomId: targetRoomId, roomName: newRoom?.name ?? null } : {}),
      ...(isAgendaChanged ? { oldAgendaId: appointment.agendaId, agendaId: targetAgendaId, agendaName: newAgenda?.name ?? null } : {}),
      ...viaMetadata(via),
    },
  });

  // Só trocou de profissional, no mesmo horário: não é remarcação (sem aviso ao cliente, webhook nem troca de coluna).
  const isSameTime = appointment.startsAt.getTime() === newStart.getTime() && appointment.endsAt.getTime() === newEnd.getTime();
  const change = isAgendaChanged && isSameTime ? "agenda_changed" : "rescheduled";
  await recordAppointmentChange({ appointmentId, change, actorId: actor.id, previousStartsAt: appointment.startsAt }).catch(
    (error: unknown) => console.warn("[agenda.reschedule] atendimento do agendamento falhou", error),
  );

  return updated;
}

/** Transação serializável; `null` quando outra transação gravou no mesmo instante. */
export async function runSerializable<T>(work: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T | null> {
  try {
    return await prisma.$transaction(work, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  } catch (error) {
    if (isSerializationConflict(error)) return null;
    throw error;
  }
}

export async function cancelAgendaAppointment({ organizationId, actor, via, appointmentId }: ActorContext & { appointmentId: string }) {
  const appointment = await prisma.appointment.findFirst({ where: { id: appointmentId, agenda: { organizationId } } });
  if (!appointment) throw new ORPCError("BAD_REQUEST", { message: "Appointment not found" });
  if (appointment.status === "CANCELLED") throw new ORPCError("BAD_REQUEST", { message: "Appointment is already cancelled" });

  const updated = await prisma.appointment.update({ where: { id: appointmentId }, data: { status: "CANCELLED", cancelledBy: "SYSTEM" } });

  await logActivity({
    organizationId,
    userId: actor.id,
    userName: actor.name,
    userEmail: actor.email,
    userImage: actor.image,
    appSlug: "spacetime",
    action: "appointment.cancelled",
    actionLabel: withVia(`Cancelou agendamento "${appointment.title ?? appointmentId}"`, via),
    resourceId: appointmentId,
    metadata: { previousStatus: appointment.status, ...viaMetadata(via) },
  });

  await recordAppointmentChange({ appointmentId, change: "cancelled", actorId: actor.id }).catch((error: unknown) =>
    console.warn("[agenda.cancel] atendimento do agendamento falhou", error),
  );

  return updated;
}

/** Marca como realizado; a regra da agenda (coluna de "concluído") roda pelo `recordAppointmentChange`. */
export async function completeAgendaAppointment({ organizationId, actor, via, appointmentId }: ActorContext & { appointmentId: string }) {
  const appointment = await prisma.appointment.findFirst({ where: { id: appointmentId, agenda: { organizationId } } });
  if (!appointment) throw new ORPCError("NOT_FOUND", { message: "Agendamento não encontrado" });
  if (appointment.status === "DONE") throw new ORPCError("BAD_REQUEST", { message: "Este agendamento já foi concluído." });
  if (appointment.status === "CANCELLED") throw new ORPCError("BAD_REQUEST", { message: "Agendamento cancelado não pode ser concluído." });

  // Só quem muda o status roda os efeitos: duas chamadas ao mesmo tempo não movem o lead duas vezes.
  const { count } = await prisma.appointment.updateMany({
    where: { id: appointmentId, status: { notIn: ["DONE", "CANCELLED"] } },
    data: { status: "DONE" },
  });
  if (count === 0) throw new ORPCError("BAD_REQUEST", { message: "Este agendamento acabou de ser concluído ou cancelado." });
  const updated = await prisma.appointment.findUniqueOrThrow({ where: { id: appointmentId } });

  await logActivity({
    organizationId,
    userId: actor.id,
    userName: actor.name,
    userEmail: actor.email,
    userImage: actor.image,
    appSlug: "spacetime",
    action: "appointment.completed",
    actionLabel: withVia(`Concluiu agendamento "${appointment.title ?? appointmentId}"`, via),
    resourceId: appointmentId,
    metadata: { previousStatus: appointment.status, ...viaMetadata(via) },
  });

  if (appointment.leadId) {
    await trackLeadEvent({ leadId: appointment.leadId, kind: "appointment_done", actorId: actor.id, metadata: { appointmentId, title: appointment.title } });
  }

  await recordAppointmentChange({ appointmentId, change: "done", actorId: actor.id }).catch((error: unknown) =>
    console.warn("[agenda.complete] atendimento do agendamento falhou", error),
  );

  return updated;
}

export type AgendaAppointmentManualStatus = "CONFIRMED" | "NO_SHOW";

const MANUAL_STATUS_RULES: Record<AgendaAppointmentManualStatus, { from: AppointmentStatus[]; action: string; label: string; refusal: string }> = {
  CONFIRMED: { from: ["PENDING"], action: "appointment.confirmed", label: "Confirmou", refusal: "Só agendamento a confirmar pode ser confirmado." },
  NO_SHOW: { from: ["PENDING", "CONFIRMED"], action: "appointment.no_show", label: "Marcou falta no", refusal: "Agendamento concluído ou cancelado não pode virar falta." },
};

/** Confirmar e "não compareceu" (spec 0184, D-4). Não move o lead nem dispara webhook. */
export async function setAgendaAppointmentStatus({
  organizationId,
  actor,
  via,
  appointmentId,
  status,
}: ActorContext & { appointmentId: string; status: AgendaAppointmentManualStatus }) {
  const rule = MANUAL_STATUS_RULES[status];
  const appointment = await prisma.appointment.findFirst({ where: { id: appointmentId, agenda: { organizationId } } });
  if (!appointment) throw new ORPCError("NOT_FOUND", { message: "Agendamento não encontrado" });
  if (!rule.from.includes(appointment.status)) throw new ORPCError("BAD_REQUEST", { message: rule.refusal });

  // Troca condicional: dois cliques ao mesmo tempo gravam uma vez só.
  // Junto com o status: se o descarte do pedido de confirmação falhar, nada é gravado e dá para clicar de novo.
  const count = await prisma.$transaction(async (tx) => {
    const { count: changedCount } = await tx.appointment.updateMany({ where: { id: appointmentId, status: { in: rule.from } }, data: { status } });
    if (changedCount > 0 && status === "CONFIRMED") await skipPendingConfirmation(tx, appointmentId);
    return changedCount;
  });
  if (count === 0) throw new ORPCError("BAD_REQUEST", { message: "Este agendamento acabou de ser alterado. Atualize a tela." });
  const updated = await prisma.appointment.findUniqueOrThrow({ where: { id: appointmentId } });

  await logActivity({
    organizationId,
    userId: actor.id,
    userName: actor.name,
    userEmail: actor.email,
    userImage: actor.image,
    appSlug: "spacetime",
    action: rule.action,
    actionLabel: withVia(`${rule.label} agendamento "${appointment.title ?? appointmentId}"`, via),
    resourceId: appointmentId,
    metadata: { previousStatus: appointment.status, ...viaMetadata(via) },
  });

  if (status === "NO_SHOW" && appointment.leadId) {
    await trackLeadEvent({ leadId: appointment.leadId, kind: "appointment_no_show", actorId: actor.id, metadata: { appointmentId, title: appointment.title } });
  }
  await publishAgendaDayChange(organizationId, appointmentId);

  return updated;
}

/** Título, observação e tipo (online ou presencial). Não mexe em horário nem status. */
export async function updateAgendaAppointmentDetails({
  organizationId,
  actor,
  via,
  appointmentId,
  changes,
}: ActorContext & { appointmentId: string; changes: { title?: string; notes?: string | null; meetingType?: MeetingType } }) {
  const existing = await prisma.appointment.findFirst({ where: { id: appointmentId, agenda: { organizationId } } });
  if (!existing) throw new ORPCError("NOT_FOUND", { message: "Agendamento não encontrado" });
  const title = changes.title?.trim();
  if (changes.title !== undefined && !title) throw new ORPCError("BAD_REQUEST", { message: "Título é obrigatório" });

  const requested = {
    ...(title ? { title } : {}),
    ...(changes.notes !== undefined ? { notes: changes.notes?.trim() || null } : {}),
    ...(changes.meetingType ? { meetingType: changes.meetingType } : {}),
  };
  const changedFields = Object.fromEntries(Object.entries(requested).filter(([field, value]) => existing[field as keyof typeof requested] !== value));
  if (Object.keys(changedFields).length === 0) return existing;

  const updated = await prisma.appointment.update({ where: { id: appointmentId }, data: changedFields });

  await logActivity({
    organizationId,
    userId: actor.id,
    userName: actor.name,
    userEmail: actor.email,
    userImage: actor.image,
    appSlug: "spacetime",
    action: "appointment.updated",
    actionLabel: withVia(`Editou o agendamento "${updated.title ?? existing.title ?? appointmentId}"`, via),
    resourceId: appointmentId,
    metadata: { changed: Object.keys(changedFields), ...viaMetadata(via) },
  });

  return updated;
}
