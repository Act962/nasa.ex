// Envio diário do checklist: roda na varredura de hora em hora (`polling-tickers.ts`), sem cron próprio.
// Acha os quadros cuja hora chegou, marca o dia e dispara um evento de envio por card.

import prisma from "@/lib/prisma";
import type { InlineStep } from "@/inngest/inline-step";
import { DEFAULT_TIME_ZONE } from "@/features/checklist-broadcast/lib/checklist-message";
import {
  isDailyRunDue,
  readLocalClock,
  shouldIncludeInDaily,
} from "@/features/checklist-broadcast/lib/daily-schedule";
import {
  CHECKLIST_SEND_REQUESTED_EVENT,
  type ChecklistSendRequestedData,
} from "@/features/checklist-broadcast/lib/events";

const MAX_CARDS_PER_WORKSPACE = 40;
const CANDIDATE_CARDS_LIMIT = 200;

export async function runChecklistDailyDispatch(step: InlineStep) {
  const now = new Date();
  const clock = readLocalClock(now, DEFAULT_TIME_ZONE);

  const candidates = await prisma.workspaceChecklistBroadcast.findMany({
    where: {
      dailyEnabled: true,
      instanceId: { not: null },
      groupJid: { not: null },
      workspace: { isArchived: false },
    },
    select: {
      workspaceId: true,
      dailyEnabled: true,
      dailyTime: true,
      dailyWeekdays: true,
      lastDailyRunOn: true,
      dailyScope: true,
      attentionWindowDays: true,
      workspace: { select: { organizationId: true } },
    },
  });
  const dueWorkspaces = candidates.filter((candidate) => isDailyRunDue(candidate, clock));

  let cardsQueued = 0;
  for (const settings of dueWorkspaces) {
    // Marca antes de enviar: dois ticks ou uma repetição não mandam o checklist duas vezes no dia.
    const claim = await prisma.workspaceChecklistBroadcast.updateMany({
      where: {
        workspaceId: settings.workspaceId,
        OR: [{ lastDailyRunOn: null }, { lastDailyRunOn: { not: clock.dateKey } }],
      },
      data: { lastDailyRunOn: clock.dateKey },
    });
    if (claim.count === 0) continue;

    const actions = await prisma.action.findMany({
      where: {
        workspaceId: settings.workspaceId,
        isDone: false,
        isArchived: false,
        subActions: { some: { isDone: false } },
      },
      select: { id: true, subActions: { select: { isDone: true, finishDate: true } } },
      orderBy: { dueDate: { sort: "asc", nulls: "last" } },
      take: CANDIDATE_CARDS_LIMIT,
    });
    const selectedActionIds = actions
      .filter((action) =>
        shouldIncludeInDaily(action.subActions, settings.dailyScope, {
          now,
          timeZone: DEFAULT_TIME_ZONE,
          attentionWindowDays: settings.attentionWindowDays,
        }),
      )
      .slice(0, MAX_CARDS_PER_WORKSPACE)
      .map((action) => action.id);
    if (selectedActionIds.length === 0) continue;

    const events = selectedActionIds.map((actionId) => ({
      name: CHECKLIST_SEND_REQUESTED_EVENT,
      data: {
        actionId,
        organizationId: settings.workspace.organizationId,
        trigger: "DAILY",
      } satisfies ChecklistSendRequestedData,
    }));
    await step.sendEvent(`checklist-daily-${settings.workspaceId}`, events);
    cardsQueued += events.length;
  }

  return { workspaces: dueWorkspaces.length, cardsQueued };
}
