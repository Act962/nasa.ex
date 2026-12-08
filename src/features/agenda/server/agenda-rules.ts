import "server-only";
import prisma from "@/lib/prisma";
import { NOTIF_TYPES } from "@/features/admin/lib/notification-service";
import { resolveOrgAdmins } from "@/features/alerts/lib/audience-resolver";
import { moveLeadToStage } from "@/features/leads/lib/move-lead";
import { sendTeamNotice } from "@/features/workflows/lib/team-notice";
import { leadPhoneVariants } from "@/utils/format-phone";
import { renderNoticeMessage } from "../lib/notice-message";
import { DEFAULT_AGENDA_TIMEZONE } from "./agenda-slots";

// Regras opcionais de cada agenda (spec 0167): para qual coluna o lead vai a cada mudança do horário e quem da equipe é
// avisado. Roda na hora, depois de gravar o horário; falha aqui nunca desfaz o agendamento (RNF-2).

export type AgendaRuleChange = "scheduled" | "rescheduled" | "cancelled" | "done";

const ACTIVE_STATUSES = ["PENDING", "CONFIRMED"] as const;

const NOTICE_TITLES: Record<Exclude<AgendaRuleChange, "done">, string> = {
  scheduled: "Novo agendamento",
  rescheduled: "Agendamento remarcado",
  cancelled: "Agendamento cancelado",
};

const NOTICE_EVENTS: Record<Exclude<AgendaRuleChange, "done">, string> = {
  scheduled: "marcou",
  rescheduled: "remarcou",
  cancelled: "cancelou",
};

function formatDate(date: Date): string {
  return date.toLocaleDateString("pt-BR", { timeZone: DEFAULT_AGENDA_TIMEZONE, day: "2-digit", month: "2-digit" });
}

function formatTime(date: Date): string {
  return date.toLocaleTimeString("pt-BR", { timeZone: DEFAULT_AGENDA_TIMEZONE, hour: "2-digit", minute: "2-digit" });
}

function formatDateTime(date: Date): string {
  return date.toLocaleString("pt-BR", {
    timeZone: DEFAULT_AGENDA_TIMEZONE,
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

async function loadRuleContext(appointmentId: string) {
  return prisma.appointment.findUnique({
    where: { id: appointmentId },
    select: {
      id: true,
      startsAt: true,
      leadId: true,
      agendaId: true,
      lead: { select: { id: true, name: true, phone: true, trackingId: true, responsibleId: true } },
      agenda: {
        select: {
          name: true,
          trackingId: true,
          organizationId: true,
          bookedStatusId: true,
          rescheduledStatusId: true,
          cancelledStatusId: true,
          doneStatusId: true,
          notifyOnBooked: true,
          notifyOnRescheduled: true,
          notifyOnCancelled: true,
          notifyByWhatsApp: true,
          notifyByEmail: true,
          noticeMessage: true,
          responsibles: { select: { userId: true } },
        },
      },
    },
  });
}

type RuleContext = NonNullable<Awaited<ReturnType<typeof loadRuleContext>>>;

function targetStatusId(agenda: RuleContext["agenda"], change: AgendaRuleChange): string | null {
  if (change === "scheduled") return agenda.bookedStatusId;
  if (change === "rescheduled") return agenda.rescheduledStatusId;
  if (change === "cancelled") return agenda.cancelledStatusId;
  return agenda.doneStatusId;
}

function shouldNotify(agenda: RuleContext["agenda"], change: AgendaRuleChange): change is Exclude<AgendaRuleChange, "done"> {
  if (change === "scheduled") return agenda.notifyOnBooked;
  if (change === "rescheduled") return agenda.notifyOnRescheduled;
  if (change === "cancelled") return agenda.notifyOnCancelled;
  return false;
}

/** Cancelado com outro horário ativo nessa agenda: o lead continua onde está (RF-4). */
async function hasOtherActiveAppointment(context: RuleContext): Promise<boolean> {
  const other = await prisma.appointment.findFirst({
    where: {
      id: { not: context.id },
      leadId: context.leadId,
      agendaId: context.agendaId,
      status: { in: [...ACTIVE_STATUSES] },
      endsAt: { gt: new Date() },
    },
    select: { id: true },
  });
  return Boolean(other);
}

async function moveLead(context: RuleContext, change: AgendaRuleChange): Promise<void> {
  const statusId = targetStatusId(context.agenda, change);
  const lead = context.lead;
  // Só no funil da agenda (RF-3): lead levado para outro funil não volta sozinho.
  if (!statusId || !lead || lead.trackingId !== context.agenda.trackingId) return;
  if (change === "cancelled" && (await hasOtherActiveAppointment(context))) return;
  await moveLeadToStage({ leadId: lead.id, toTrackingId: context.agenda.trackingId, toStatusId: statusId });
}

/** Responsáveis da agenda; sem nenhum, o responsável pelo lead; sem ele, os administradores (RF-6). */
async function resolveRecipientIds(context: RuleContext, actorId: string | null): Promise<string[]> {
  const { organizationId } = context.agenda;
  const keepMembers = async (candidates: string[]) => {
    if (candidates.length === 0) return [];
    const members = await prisma.member.findMany({
      where: { organizationId, userId: { in: candidates } },
      select: { userId: true },
    });
    const memberIds = new Set(members.map((member) => member.userId));
    return [...new Set(candidates)].filter((userId) => memberIds.has(userId));
  };
  // Responsável que saiu da empresa não conta: o próximo da fila assume.
  const responsibles = await keepMembers(context.agenda.responsibles.map((responsible) => responsible.userId));
  if (responsibles.length > 0) return responsibles.filter((userId) => userId !== actorId);
  const leadResponsible = await keepMembers(context.lead?.responsibleId ? [context.lead.responsibleId] : []);
  if (leadResponsible.length > 0) return leadResponsible.filter((userId) => userId !== actorId);
  return (await keepMembers(await resolveOrgAdmins(organizationId))).filter((userId) => userId !== actorId);
}

async function notifyTeam(params: {
  context: RuleContext;
  change: Exclude<AgendaRuleChange, "done">;
  actorId: string | null;
  previousStartsAt: Date | null;
}): Promise<void> {
  const { context, change } = params;
  const { agenda } = context;
  const lead = context.lead;
  if (!lead) return;
  const recipientIds = await resolveRecipientIds(context, params.actorId);
  if (recipientIds.length === 0) return;

  const leadLabel = lead.name && lead.name !== "Sem nome" ? lead.name : (lead.phone ?? "Cliente");
  const when = formatDateTime(context.startsAt);
  const actor = params.actorId ? await prisma.user.findUnique({ where: { id: params.actorId }, select: { name: true } }) : null;
  const previous = change === "rescheduled" && params.previousStartsAt ? formatDateTime(params.previousStartsAt) : null;
  // Feito pela equipe: o aviso diz quem foi, para não parecer que o cliente mexeu.
  const summary = actor
    ? previous
      ? `${actor.name} remarcou ${leadLabel} de ${previous} para ${when}.`
      : change === "cancelled"
        ? `${actor.name} cancelou o horário de ${leadLabel} em ${when}.`
        : `${actor.name} marcou ${leadLabel} para ${when}.`
    : previous
      ? `${leadLabel} remarcou de ${previous} para ${when}.`
      : change === "cancelled"
        ? `${leadLabel} cancelou o horário de ${when}.`
        : `${leadLabel} marcou para ${when}.`;
  const title = `${NOTICE_TITLES[change]} · ${leadLabel}`;
  // Texto escrito pela empresa (spec 0168); sem ele, o padrão.
  const body = agenda.noticeMessage
    ? renderNoticeMessage(agenda.noticeMessage, {
        lead: leadLabel,
        telefone: lead.phone ?? "",
        evento: NOTICE_EVENTS[change],
        data: formatDate(context.startsAt),
        hora: formatTime(context.startsAt),
        data_anterior: params.previousStartsAt ? formatDate(params.previousStartsAt) : "",
        hora_anterior: params.previousStartsAt ? formatTime(params.previousStartsAt) : "",
        agenda: agenda.name,
        quem: actor?.name ?? leadLabel,
      })
    : [summary, `Agenda: ${agenda.name}`].join("\n");
  const conversation = await prisma.conversation.findFirst({
    where: { leadId: lead.id, trackingId: lead.trackingId },
    select: { id: true },
  });
  const actionUrl = conversation ? `/tracking-chat/${conversation.id}` : `/contatos/${lead.id}`;
  await sendTeamNotice({
    organizationId: agenda.organizationId,
    recipientIds,
    type: NOTIF_TYPES.AGENDA_APPOINTMENT_CHANGE,
    appKey: "spacetime",
    title,
    body,
    actionUrl,
    metadata: { appointmentId: context.id, leadId: lead.id, change },
    severity: change === "cancelled" ? "warning" : "info",
    whatsApp: agenda.notifyByWhatsApp
      ? {
          trackingId: agenda.trackingId,
          chargeDescription: "Agenda — Avisar a equipe",
          blockedPhones: new Set(lead.phone ? leadPhoneVariants(lead.phone) : []),
        }
      : null,
    byEmail: agenda.notifyByEmail,
    logTag: "agenda-rules",
  });
}

/** Move o lead e avisa a equipe conforme a configuração da agenda. Chamar depois de gravar a mudança. */
export async function applyAgendaRules(params: {
  appointmentId: string;
  change: AgendaRuleChange;
  actorId?: string | null;
  previousStartsAt?: Date | null;
}): Promise<void> {
  try {
    const context = await loadRuleContext(params.appointmentId);
    if (!context?.leadId) return;
    const { change } = params;
    await moveLead(context, change).catch((error: unknown) => console.warn("[agenda-rules] mover o lead falhou", error));
    if (shouldNotify(context.agenda, change)) {
      await notifyTeam({ context, change, actorId: params.actorId ?? null, previousStartsAt: params.previousStartsAt ?? null });
    }
  } catch (error) {
    console.warn("[agenda-rules] regras da agenda falharam", params.appointmentId, error);
  }
}
