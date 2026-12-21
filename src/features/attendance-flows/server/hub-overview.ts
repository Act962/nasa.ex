import prisma from "@/lib/prisma";
import { parseAttendanceEntry } from "@/features/attendance-flows/lib/entry-rules";

// Central do atendimento (spec 0186): leitura do que está ligado e do que pede atenção. Só consulta; nada é gravado.

const FLOW_TIMEZONE_OFFSET = "-03:00";
const MAX_NUMBERS = 50;
const MAX_FLOWS = 500;
const MAX_ATTENTION_PER_KIND = 5;
const FAILED_CAMPAIGN_WINDOW_MS = 7 * 24 * 60 * 60_000;
const FAILED_FOLLOW_UP_WINDOW_MS = 7 * 24 * 60 * 60_000;
const FOLLOW_UPS_LIMIT = 50;

function startOfTodayInSaoPaulo(now: Date): Date {
  const localDate = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(now);
  return new Date(`${localDate}T00:00:00${FLOW_TIMEZONE_OFFSET}`);
}

export type HubAttentionItem =
  | { kind: "number_disconnected"; id: string; title: string; detail: string; trackingId: string }
  | { kind: "campaign_failed"; id: string; title: string; detail: string }
  | { kind: "follow_up_failed"; id: string; title: string; detail: string; leadId: string };

// Retorno que falhou de vez fica com isActive=false (fire-due-triggers): a falha vale pelo lastError recente.
function failedFollowUpsWhere(organizationId: string, now: Date) {
  return {
    organizationId,
    lastError: { not: null },
    updatedAt: { gte: new Date(now.getTime() - FAILED_FOLLOW_UP_WINDOW_MS) },
  };
}

export async function loadAttendanceHubOverview(organizationId: string, options: { canSeeCampaigns: boolean }) {
  const now = new Date();
  const [instances, flows, runsToday, failedCampaigns, failedFollowUps, scheduledFollowUps, activeCampaigns] = await Promise.all([
    prisma.whatsAppInstance.findMany({
      where: { organizationId, tracking: { isArchived: false } },
      select: {
        id: true,
        status: true,
        provider: true,
        phoneNumber: true,
        profileName: true,
        updatedAt: true,
        trackingId: true,
        tracking: { select: { name: true, globalAiActive: true } },
      },
      orderBy: { createdAt: "asc" },
      take: MAX_NUMBERS,
    }),
    prisma.workflow.findMany({
      where: { organizationId, kind: "ATTENDANCE" },
      select: {
        id: true,
        name: true,
        isActive: true,
        trackingLinks: { select: { trackingId: true } },
        nodes: { where: { type: "ATTENDANCE_START" }, select: { data: true }, take: 1 },
      },
      take: MAX_FLOWS,
    }),
    prisma.workflowRun.count({
      where: { workflow: { organizationId, kind: "ATTENDANCE" }, startedAt: { gte: startOfTodayInSaoPaulo(now) } },
    }),
    options.canSeeCampaigns
      ? prisma.broadcast.findMany({
          where: { organizationId, status: "FAILED", updatedAt: { gte: new Date(now.getTime() - FAILED_CAMPAIGN_WINDOW_MS) } },
          select: { id: true, name: true, failedCount: true, tracking: { select: { name: true } } },
          orderBy: { updatedAt: "desc" },
          take: MAX_ATTENTION_PER_KIND,
        })
      : [],
    prisma.leadTrigger.findMany({
      where: failedFollowUpsWhere(organizationId, now),
      select: { id: true, title: true, lastError: true, lead: { select: { id: true, name: true } } },
      orderBy: { updatedAt: "desc" },
      take: MAX_ATTENTION_PER_KIND,
    }),
    prisma.leadTrigger.count({ where: { organizationId, isActive: true, nextRunAt: { not: null } } }),
    options.canSeeCampaigns
      ? prisma.broadcast.count({ where: { organizationId, status: { in: ["SENDING", "SCHEDULED"] } } })
      : null,
  ]);

  const activeFlows = flows.filter((flow) => flow.isActive);
  const numbers = instances.map((instance) => ({
    id: instance.id,
    trackingId: instance.trackingId,
    trackingName: instance.tracking.name,
    phoneNumber: instance.phoneNumber,
    profileName: instance.profileName,
    isOfficial: instance.provider === "META_CLOUD",
    isConnected: instance.status === "CONNECTED",
    isAiActive: instance.tracking.globalAiActive,
    activeFlows: activeFlows
      .filter((flow) => flow.trackingLinks.some((link) => link.trackingId === instance.trackingId))
      .map((flow) => ({ id: flow.id, name: flow.name, entryMode: parseAttendanceEntry(flow.nodes[0]?.data).mode })),
  }));

  const attention: HubAttentionItem[] = [
    ...numbers
      .filter((number) => !number.isConnected)
      .map((number) => ({
        kind: "number_disconnected" as const,
        id: number.id,
        title: `Número "${number.trackingName}" desconectado`,
        detail: "Fluxos, IA e lembretes desse número estão parados.",
        trackingId: number.trackingId,
      })),
    ...failedCampaigns.map((campaign) => ({
      kind: "campaign_failed" as const,
      id: campaign.id,
      title: `Campanha "${campaign.name}" falhou`,
      detail: `${campaign.tracking.name} · ${campaign.failedCount} envios com falha`,
    })),
    ...failedFollowUps.map((followUp) => ({
      kind: "follow_up_failed" as const,
      id: followUp.id,
      title: `Retorno do lead com erro: ${followUp.lead.name}`,
      detail: followUp.lastError ?? followUp.title,
      leadId: followUp.lead.id,
    })),
  ];

  return {
    stats: {
      runsToday,
      activeFlowCount: activeFlows.length,
      flowCount: flows.length,
      connectedNumberCount: numbers.filter((number) => number.isConnected).length,
      numberCount: numbers.length,
      scheduledFollowUps,
      activeCampaigns,
    },
    attention,
    numbers,
  };
}

export async function listLeadFollowUps(params: { organizationId: string; scope: "upcoming" | "failed" }) {
  const rows = await prisma.leadTrigger.findMany({
    where:
      params.scope === "failed"
        ? failedFollowUpsWhere(params.organizationId, new Date())
        : { organizationId: params.organizationId, isActive: true, nextRunAt: { not: null } },
    select: {
      id: true,
      title: true,
      template: true,
      nextRunAt: true,
      lastFiredAt: true,
      lastError: true,
      failureCount: true,
      lead: { select: { id: true, name: true } },
    },
    orderBy: params.scope === "failed" ? { updatedAt: "desc" } : { nextRunAt: "asc" },
    take: FOLLOW_UPS_LIMIT,
  });
  return { items: rows };
}
