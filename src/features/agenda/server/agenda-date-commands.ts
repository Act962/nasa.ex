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

  const dateOverride = await prisma.agendaDateOverride.upsert({
    where: { agendaId_date: { agendaId: agenda.id, date: params.date } },
    create: { agendaId: agenda.id, date: params.date, isBlocked: params.isBlocked },
    update: { isBlocked: params.isBlocked },
  });

  const day = dayjs.tz(params.date, "YYYY-MM-DD", DEFAULT_AGENDA_TIMEZONE);
  const appointmentsOnDay = await prisma.appointment.findMany({
    where: { agendaId: agenda.id, status: { notIn: ["CANCELLED"] }, startsAt: { gte: day.startOf("day").toDate(), lte: day.endOf("day").toDate() } },
    select: { id: true, title: true, startsAt: true, status: true },
    orderBy: { startsAt: "asc" },
  });

  const label = `${params.isBlocked ? "Bloqueou" : "Liberou"} o dia ${day.format("DD/MM/YYYY")} na agenda "${agenda.name}"`;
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
