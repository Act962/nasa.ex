import "server-only";

import { inngest } from "@/inngest/client";
import prisma from "@/lib/prisma";
import { parseAttendanceEntry } from "@/features/attendance-flows/lib/entry-rules";
import { trackingIdsOfFlow } from "@/features/attendance-flows/server/flow-scope";
import { claimAttendanceRun } from "@/features/attendance-flows/server/lock";
import { birthdayInYearOf, birthdayKeysForDay, ageOnBirthday, NO_OFFERS_TAG_NAME } from "../lib/birthday";
import { buildBirthdayOffer, loadBirthdayDiscount } from "./birthday-offer";

// Rotina diária do aniversário (spec 0163, RNF-1 a RNF-4): começa o fluxo de aniversário do FlowAstro para cada
// cliente que faz aniversário hoje. Empresa sem fluxo de aniversário ligado nem é consultada (RNF-2).

/** Intervalo entre os envios da mesma empresa: não parece disparo em massa no número (D-4). */
const SEND_SPACING_MS = 30_000;
const MAX_BIRTHDAYS_PER_ORG = 1000;

export interface BirthdayFlowsOfOrganization {
  organizationId: string;
  /** Número (funil) → fluxo de aniversário dele. O mais antigo vence se houver dois (CB-5). */
  flowByTrackingId: Record<string, string>;
}

export async function findBirthdayFlows(): Promise<BirthdayFlowsOfOrganization[]> {
  const startNodes = await prisma.node.findMany({
    where: {
      type: "ATTENDANCE_START",
      data: { path: ["mode"], equals: "BIRTHDAY" },
      workflow: { kind: "ATTENDANCE", isActive: true },
    },
    orderBy: { workflow: { createdAt: "asc" } },
    select: {
      data: true,
      workflow: {
        select: { id: true, organizationId: true, trackingId: true, trackingLinks: { select: { trackingId: true } } },
      },
    },
  });

  const byOrganization = new Map<string, BirthdayFlowsOfOrganization>();
  for (const node of startNodes) {
    const flow = node.workflow;
    if (!flow.organizationId || parseAttendanceEntry(node.data).mode !== "BIRTHDAY") continue;
    const organization = byOrganization.get(flow.organizationId) ?? { organizationId: flow.organizationId, flowByTrackingId: {} };
    for (const trackingId of trackingIdsOfFlow(flow)) {
      organization.flowByTrackingId[trackingId] ??= flow.id;
    }
    byOrganization.set(flow.organizationId, organization);
  }
  return [...byOrganization.values()].filter((organization) => Object.keys(organization.flowByTrackingId).length > 0);
}

function isUniqueViolation(error: unknown): boolean {
  return !!error && typeof error === "object" && "code" in error && (error as { code?: unknown }).code === "P2002";
}

export async function dispatchBirthdaysOfOrganization(
  organization: BirthdayFlowsOfOrganization,
  todayIso: string,
): Promise<{ found: number; started: number; skipped: number }> {
  const trackingIds = Object.keys(organization.flowByTrackingId);
  const leads = await prisma.lead.findMany({
    where: {
      trackingId: { in: trackingIds },
      birthdayKey: { in: birthdayKeysForDay(todayIso) },
      isArchived: false,
      currentAction: { not: "LOST" },
      phone: { not: null },
      leadTags: { none: { tag: { name: NO_OFFERS_TAG_NAME } } },
    },
    orderBy: { createdAt: "asc" },
    take: MAX_BIRTHDAYS_PER_ORG,
    select: { id: true, trackingId: true, birthDate: true },
  });
  const celebratingToday = leads.filter(
    (lead) => lead.birthDate && birthdayInYearOf(lead.birthDate.toISOString().slice(0, 10), todayIso) === todayIso,
  );
  if (celebratingToday.length === 0) return { found: 0, started: 0, skipped: 0 };

  const discount = await loadBirthdayDiscount(organization.organizationId);
  const year = todayIso.slice(0, 4);
  const startTime = Date.now();
  const events: { name: string; data: Record<string, unknown>; ts: number }[] = [];
  let skipped = 0;

  for (const lead of celebratingToday) {
    const workflowId = organization.flowByTrackingId[lead.trackingId];
    if (!workflowId) continue;
    // Uma mensagem por cliente por ano, mesmo se a rotina rodar duas vezes (RNF-4).
    try {
      await prisma.workflowScheduleClaim.create({ data: { workflowId, slotKey: `birthday:${lead.id}:${year}` } });
    } catch (error) {
      if (isUniqueViolation(error)) {
        skipped++;
        continue;
      }
      throw error;
    }

    const startsAt = new Date(startTime + events.length * SEND_SPACING_MS);
    // Cliente no meio de outro fluxo: não interrompe a conversa dele.
    const runId = await claimAttendanceRun({ workflowId, leadId: lead.id, entryMode: "BIRTHDAY", startsAt });
    if (!runId) {
      skipped++;
      continue;
    }
    const birthIso = lead.birthDate!.toISOString().slice(0, 10);
    const birthday = await buildBirthdayOffer({
      organizationId: organization.organizationId,
      leadId: lead.id,
      celebratedOn: todayIso,
      age: ageOnBirthday(birthIso, todayIso),
      discount,
    });
    events.push({
      name: "workflow/execute.workflow",
      ts: startsAt.getTime(),
      data: {
        workflowId,
        triggerType: "ATTENDANCE_START",
        leadId: lead.id,
        attendanceRunId: runId,
        initialData: { entryMode: "BIRTHDAY", trackingId: lead.trackingId, birthday },
      },
    });
  }

  if (events.length > 0) await inngest.send(events);
  return { found: celebratingToday.length, started: events.length, skipped };
}
