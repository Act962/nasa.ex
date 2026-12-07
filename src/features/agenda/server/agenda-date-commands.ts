import "server-only";
import { ORPCError } from "@orpc/server";
import dayjs from "dayjs";
import timezone from "dayjs/plugin/timezone";
import utc from "dayjs/plugin/utc";
import prisma from "@/lib/prisma";
import { logActivity } from "@/features/admin/lib/activity-logger";
import { DEFAULT_AGENDA_TIMEZONE } from "./agenda-slots";
import type { AgendaActor } from "./appointment-commands";

dayjs.extend(utc);
dayjs.extend(timezone);

// Bloquear ou liberar um dia da agenda (spec 0172). Bloquear não cancela o que já está marcado.

/** `true` só para AAAA-MM-DD de um dia que existe no calendário (recusa 2026-02-31, que o dayjs viraria 03/03). */
export function isRealCalendarDay(date: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const day = dayjs.tz(date, "YYYY-MM-DD", DEFAULT_AGENDA_TIMEZONE);
  return day.isValid() && day.format("YYYY-MM-DD") === date;
}

/** Bloqueia ou libera `date` (AAAA-MM-DD) e devolve os compromissos que continuam marcados nesse dia. */
export async function setAgendaDateBlocked(params: {
  organizationId: string;
  actor: AgendaActor;
  via?: string;
  agendaId: string;
  date: string;
  isBlocked: boolean;
}) {
  const agenda = await prisma.agenda.findFirst({ where: { id: params.agendaId, organizationId: params.organizationId }, select: { id: true, name: true } });
  if (!agenda) throw new ORPCError("NOT_FOUND", { message: "Agenda não encontrada" });

  const day = dayjs.tz(params.date, "YYYY-MM-DD", DEFAULT_AGENDA_TIMEZONE);
  if (!isRealCalendarDay(params.date)) throw new ORPCError("BAD_REQUEST", { message: "Data inválida: use AAAA-MM-DD de um dia que existe." });

  const previous = await prisma.agendaDateOverride.findUnique({ where: { agendaId_date: { agendaId: agenda.id, date: params.date } }, select: { isBlocked: true } });
  const hasChanged = (previous?.isBlocked ?? false) !== params.isBlocked;

  const dateOverride = await prisma.agendaDateOverride.upsert({
    where: { agendaId_date: { agendaId: agenda.id, date: params.date } },
    create: { agendaId: agenda.id, date: params.date, isBlocked: params.isBlocked },
    update: { isBlocked: params.isBlocked },
  });

  const appointmentsOnDay = await prisma.appointment.findMany({
    where: { agendaId: agenda.id, status: { notIn: ["CANCELLED"] }, startsAt: { gte: day.startOf("day").toDate(), lte: day.endOf("day").toDate() } },
    select: { id: true, title: true, startsAt: true, status: true },
    orderBy: { startsAt: "asc" },
  });

  if (!hasChanged) return { dateOverride, agenda, appointmentsOnDay };

  const label =`${params.isBlocked ? "Bloqueou" : "Liberou"} o dia ${day.format("DD/MM/YYYY")} na agenda "${agenda.name}"`;
  await logActivity({
    organizationId: params.organizationId,
    userId: params.actor.id,
    userName: params.actor.name,
    userEmail: params.actor.email,
    userImage: params.actor.image,
    appSlug: "spacetime",
    action: params.isBlocked ? "agenda.date.blocked" : "agenda.date.unblocked",
    actionLabel: params.via ? `${label} (via ${params.via})` : label,
    resource: agenda.name,
    resourceId: agenda.id,
    metadata: { date: params.date, ...(params.via ? { via: params.via } : {}) },
  });

  return { dateOverride, agenda, appointmentsOnDay };
}
