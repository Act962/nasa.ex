import "server-only";
import { ORPCError } from "@orpc/server";
import { Prisma } from "@/generated/prisma/client";
import prisma from "@/lib/prisma";

// Lista "A reagendar" (spec 0192, RF-10 a RF-15): quem precisa de um próximo horário e ainda não tem.
// Candidatos em páginas e quem já marcou de novo em lotes (RNF-1): nada de consulta por paciente.

export type RescheduleReason = "RETURN_DUE" | "NO_SHOW" | "CANCELLED" | "NO_NEXT";

export const RESCHEDULE_PERIOD_DAYS = [7, 30, 60, 90] as const;
export const DISMISS_REASONS = ["NOT_INTERESTED", "TREATMENT_FINISHED", "OTHER"] as const;
export type DismissReason = (typeof DISMISS_REASONS)[number];

/** Candidatos lidos por vez; a leitura segue até o fim do período, para ninguém sumir da lista. */
const CANDIDATE_PAGE_SIZE = 5000;
/** Leads por consulta: o Postgres limita os parâmetros de um pedido. */
const LEAD_ID_CHUNK_SIZE = 10000;

const CANDIDATE_SELECT = {
  id: true,
  status: true,
  startsAt: true,
  agendaId: true,
  leadId: true,
  nextReturnAt: true,
  nextReturnAgendaId: true,
  isDischarge: true,
  outcomeNote: true,
  rescheduleDismissedAt: true,
  agenda: { select: { id: true, name: true } },
  nextReturnAgenda: { select: { id: true, name: true } },
  lead: { select: { id: true, name: true, phone: true } },
} satisfies Prisma.AppointmentSelect;

type Candidate = Prisma.AppointmentGetPayload<{ select: typeof CANDIDATE_SELECT }>;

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

/** Todos os candidatos do período, do mais recente ao mais antigo. */
async function readCandidates(organizationId: string, from: Date, to: Date): Promise<Candidate[]> {
  const candidates: Candidate[] = [];
  let cursorId: string | null = null;
  while (true) {
    const page: Candidate[] = await prisma.appointment.findMany({
      where: {
        agenda: { organizationId },
        leadId: { not: null },
        lead: { isArchived: false },
        startsAt: { gte: from, lte: to },
        OR: [{ status: { in: ["NO_SHOW", "CANCELLED"] } }, { status: "DONE", isDischarge: false }],
      },
      orderBy: [{ startsAt: "desc" }, { id: "desc" }],
      take: CANDIDATE_PAGE_SIZE,
      ...(cursorId ? { cursor: { id: cursorId }, skip: 1 } : {}),
      select: CANDIDATE_SELECT,
    });
    candidates.push(...page);
    if (page.length < CANDIDATE_PAGE_SIZE) return candidates;
    cursorId = page[page.length - 1].id;
  }
}

function toChunks(leadIds: string[]): string[][] {
  return Array.from({ length: Math.ceil(leadIds.length / LEAD_ID_CHUNK_SIZE) }, (_, index) =>
    leadIds.slice(index * LEAD_ID_CHUNK_SIZE, (index + 1) * LEAD_ID_CHUNK_SIZE),
  );
}

export async function listRescheduleItems(organizationId: string, periodDays: number): Promise<RescheduleItem[]> {
  const now = new Date();
  const from = new Date(now.getTime() - periodDays * 24 * 60 * 60 * 1000);

  const candidates = await readCandidates(organizationId, from, now);
  if (candidates.length === 0) return [];

  // Tudo o que a paciente marcou depois, em qualquer agenda da empresa: resolve o item se for na agenda certa (RF-11).
  const leadIds = [...new Set(candidates.map((candidate) => candidate.leadId!))];
  const latestByLeadAgenda = new Map<string, Date>();
  for (const leadIdChunk of toChunks(leadIds)) {
    const laterAppointments = await prisma.appointment.findMany({
      where: { agenda: { organizationId }, leadId: { in: leadIdChunk }, status: { not: "CANCELLED" }, startsAt: { gt: from } },
      select: { leadId: true, agendaId: true, startsAt: true },
    });
    for (const later of laterAppointments) {
      const key = `${later.leadId}:${later.agendaId}`;
      const current = latestByLeadAgenda.get(key);
      if (!current || later.startsAt > current) latestByLeadAgenda.set(key, later.startsAt);
    }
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
    // Dispensado também conta como visto: senão um motivo mais antigo voltaria no lugar dele.
    if (candidate.rescheduleDismissedAt) continue;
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

  const conversationByLead = new Map<string, string>();
  for (const leadIdChunk of toChunks([...new Set(items.map((item) => item.lead.id))])) {
    const conversations = await prisma.conversation.findMany({
      where: { leadId: { in: leadIdChunk } },
      orderBy: { lastMessageAt: "desc" },
      select: { id: true, leadId: true },
    });
    for (const conversation of conversations) {
      if (conversation.leadId && !conversationByLead.has(conversation.leadId)) conversationByLead.set(conversation.leadId, conversation.id);
    }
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
