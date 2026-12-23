import "server-only";
import { ORPCError } from "@orpc/server";
import prisma from "@/lib/prisma";

// Lista "A reagendar" (spec 0192, RF-10 a RF-15): quem precisa de um próximo horário e ainda não tem.
// Uma consulta para os candidatos e outra para saber quem já marcou de novo (RNF-1): nada de consulta por paciente.

export type RescheduleReason = "RETURN_DUE" | "NO_SHOW" | "CANCELLED" | "NO_NEXT";

export const RESCHEDULE_PERIOD_DAYS = [7, 30, 60, 90] as const;
export const DISMISS_REASONS = ["NOT_INTERESTED", "TREATMENT_FINISHED", "OTHER"] as const;
export type DismissReason = (typeof DISMISS_REASONS)[number];

/** Teto de candidatos lidos: com 20 mil agendamentos no período, a lista continua num pedido só. */
const MAX_CANDIDATES = 5000;

export interface RescheduleItem {
  appointmentId: string;
  reason: RescheduleReason;
  /** Data do agendamento que gerou o motivo. */
  happenedAt: Date;
  suggestedDate: Date | null;
  note: string | null;
  lead: { id: string; name: string; phone: string | null };
  conversationId: string | null;
  /** Agenda onde a paciente deve ser marcada (a indicada no desfecho, ou a mesma). */
  agenda: { id: string; name: string };
  /** Agenda da consulta de origem, quando diferente (indicação). */
  fromAgendaName: string | null;
}

function reasonFor(appointment: { status: string; nextReturnAt: Date | null; isDischarge: boolean }): RescheduleReason | null {
  if (appointment.status === "NO_SHOW") return "NO_SHOW";
  if (appointment.status === "CANCELLED") return "CANCELLED";
  if (appointment.status !== "DONE" || appointment.isDischarge) return null;
  return appointment.nextReturnAt ? "RETURN_DUE" : "NO_NEXT";
}

export async function listRescheduleItems(organizationId: string, periodDays: number): Promise<RescheduleItem[]> {
  const now = new Date();
  const from = new Date(now.getTime() - periodDays * 24 * 60 * 60 * 1000);

  const candidates = await prisma.appointment.findMany({
    where: {
      agenda: { organizationId },
      leadId: { not: null },
      lead: { isArchived: false },
      startsAt: { gte: from, lte: now },
      rescheduleDismissedAt: null,
      OR: [{ status: { in: ["NO_SHOW", "CANCELLED"] } }, { status: "DONE", isDischarge: false }],
    },
    orderBy: { startsAt: "desc" },
    take: MAX_CANDIDATES,
    select: {
      id: true,
      status: true,
      startsAt: true,
      agendaId: true,
      leadId: true,
      nextReturnAt: true,
      nextReturnAgendaId: true,
      isDischarge: true,
      outcomeNote: true,
      agenda: { select: { id: true, name: true } },
      nextReturnAgenda: { select: { id: true, name: true } },
      lead: { select: { id: true, name: true, phone: true } },
    },
  });
  if (candidates.length === 0) return [];

  // Tudo o que a paciente marcou depois, em qualquer agenda da empresa: resolve o item se for na agenda certa (RF-11).
  const leadIds = [...new Set(candidates.map((candidate) => candidate.leadId!))];
  const laterAppointments = await prisma.appointment.findMany({
    where: { agenda: { organizationId }, leadId: { in: leadIds }, status: { not: "CANCELLED" }, startsAt: { gt: from } },
    select: { leadId: true, agendaId: true, startsAt: true },
  });
  const latestByLeadAgenda = new Map<string, Date>();
  for (const later of laterAppointments) {
    const key = `${later.leadId}:${later.agendaId}`;
    const current = latestByLeadAgenda.get(key);
    if (!current || later.startsAt > current) latestByLeadAgenda.set(key, later.startsAt);
  }

  const items: RescheduleItem[] = [];
  const seen = new Set<string>();
  for (const candidate of candidates) {
    const reason = reasonFor(candidate);
    if (!reason) continue;
    const targetAgenda = reason === "RETURN_DUE" && candidate.nextReturnAgenda ? candidate.nextReturnAgenda : candidate.agenda;
    const key = `${candidate.leadId}:${targetAgenda.id}`;
    // Mais recente primeiro: um item por paciente e agenda.
    if (seen.has(key)) continue;
    seen.add(key);
    const latest = latestByLeadAgenda.get(key);
    if (latest && latest > candidate.startsAt) continue;
    items.push({
      appointmentId: candidate.id,
      reason,
      happenedAt: candidate.startsAt,
      suggestedDate: reason === "RETURN_DUE" ? candidate.nextReturnAt : null,
      note: candidate.outcomeNote,
      lead: { id: candidate.lead!.id, name: candidate.lead!.name, phone: candidate.lead!.phone },
      conversationId: null,
      agenda: targetAgenda,
      fromAgendaName: targetAgenda.id !== candidate.agenda.id ? candidate.agenda.name : null,
    });
  }

  const conversations = await prisma.conversation.findMany({
    where: { leadId: { in: [...new Set(items.map((item) => item.lead.id))] } },
    orderBy: { lastMessageAt: "desc" },
    select: { id: true, leadId: true },
  });
  const conversationByLead = new Map<string, string>();
  for (const conversation of conversations) {
    if (conversation.leadId && !conversationByLead.has(conversation.leadId)) conversationByLead.set(conversation.leadId, conversation.id);
  }
  return items.map((item) => ({ ...item, conversationId: conversationByLead.get(item.lead.id) ?? null }));
}

/** Dispensar vale para o agendamento de origem; um motivo novo (outra falta) gera outro item (D-5, CA-7). */
export async function dismissRescheduleItem(organizationId: string, appointmentId: string, reason: DismissReason) {
  const { count } = await prisma.appointment.updateMany({
    where: { id: appointmentId, agenda: { organizationId } },
    data: { rescheduleDismissedAt: new Date(), rescheduleDismissReason: reason },
  });
  if (count === 0) throw new ORPCError("NOT_FOUND", { message: "Agendamento não encontrado" });
}
