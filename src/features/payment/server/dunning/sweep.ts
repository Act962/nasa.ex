import "server-only";

import prisma from "@/lib/prisma";
import { inngest } from "@/inngest/client";
import { PENDING_ENTRY_STATUSES } from "@/features/payment/server/entries/entry-include";
import { noticeFireAt } from "./schedule";

// Varredura da régua (spec 0115, D-9): todo dia útil às 9h decide quais avisos saem hoje, a partir do
// vencimento atual. Substitui o evento marcado com semanas de antecedência, que o Inngest podia perder
// sem deixar rastro. Também roda pelo botão "Rodar a régua agora".

/** Aviso atrasado até 3 dias ainda sai (domingo, feriado, Inngest fora do ar); mais velho que isso, não. */
const LOOKBACK_DAYS = 3;
/** Folga da janela de vencimentos: domingo e feriados empurram o aviso alguns dias para frente. */
const DUE_WINDOW_SLACK_DAYS = 5;
const DAY_MS = 24 * 60 * 60 * 1000;
const ENTRY_BATCH_SIZE = 500;
const EVENTS_PER_SEND = 500;
const BRAZIL_UTC_OFFSET_MS = 3 * 60 * 60 * 1000;

type RuleStep = { id: string; daysOffset: number };

export type DueDunningNotice = {
  entryId: string;
  stepId: string;
  organizationId: string;
  fireAtMs: number;
  dueDateMs: number;
};

function toBrazilDay(date: Date): string {
  return new Date(date.getTime() - BRAZIL_UTC_OFFSET_MS).toISOString().slice(0, 10);
}

type SweepEntry = { dueDate: Date; createdAt: Date; dunningPausedUntil: Date | null };

/**
 * O passo mais recente cuja hora já chegou, se ainda estiver dentro da tolerância de atraso. O atraso
 * conta do fim da pausa (o aviso que caiu nela sai quando ela acaba). Aviso de antes ou do dia do
 * vencimento só sai no próprio dia ("vence hoje" no dia seguinte é mentira), e aviso de antes de a
 * cobrança existir não sai (conta lançada já vencida não dispara cobrança sozinha).
 */
function findLatestDueStep(entry: SweepEntry, stepsByOffsetDesc: RuleStep[], now: Date) {
  for (const step of stepsByOffsetDesc) {
    const fireAt = noticeFireAt(entry.dueDate, step.daysOffset);
    if (fireAt.getTime() > now.getTime()) continue;
    if (fireAt.getTime() < entry.createdAt.getTime()) return null;
    const lateSince = Math.max(fireAt.getTime(), entry.dunningPausedUntil?.getTime() ?? 0);
    if (lateSince <= now.getTime() - LOOKBACK_DAYS * DAY_MS) return null;
    if (step.daysOffset <= 0 && toBrazilDay(fireAt) !== toBrazilDay(now)) return null;
    return { step, fireAt };
  }
  return null;
}

/**
 * Avisos da régua que deviam ter saído até agora e ainda não têm registro. Por cobrança, só o passo
 * mais recente: quem ficou dias sem aviso recebe um, não a fila inteira de uma vez.
 */
export async function findDueDunningNotices(params: {
  now: Date;
  organizationId?: string;
}): Promise<DueDunningNotice[]> {
  const { now, organizationId } = params;
  const rules = await prisma.paymentDunningRule.findMany({
    where: { isActive: true, ...(organizationId ? { organizationId } : {}) },
    select: {
      id: true,
      steps: { where: { enabled: true, channel: { not: "SMS" } }, select: { id: true, daysOffset: true } },
    },
  });
  const stepsByRule = new Map(
    rules
      .filter((rule) => rule.steps.length > 0)
      .map((rule) => [rule.id, [...rule.steps].sort((first, second) => second.daysOffset - first.daysOffset)]),
  );
  if (stepsByRule.size === 0) return [];

  const offsets = [...stepsByRule.values()].flat().map((step) => step.daysOffset);
  const dueFrom = new Date(now.getTime() - (Math.max(...offsets) + LOOKBACK_DAYS + DUE_WINDOW_SLACK_DAYS) * DAY_MS);
  const dueTo = new Date(now.getTime() - (Math.min(...offsets) - 1) * DAY_MS);

  const notices: DueDunningNotice[] = [];
  let cursorId: string | undefined;
  for (;;) {
    const entries = await prisma.paymentEntry.findMany({
      where: {
        type: "RECEIVABLE",
        status: { in: [...PENDING_ENTRY_STATUSES] },
        dunningRuleId: { in: [...stepsByRule.keys()] },
        OR: [{ dunningPausedUntil: null }, { dunningPausedUntil: { lte: now } }],
        AND: [
          {
            OR: [
              { dueDate: { gte: dueFrom, lte: dueTo } },
              // Pausa que acabou há pouco: o vencimento pode ser bem anterior à janela.
              { dunningPausedUntil: { gte: new Date(now.getTime() - LOOKBACK_DAYS * DAY_MS), lte: now } },
            ],
          },
        ],
        ...(organizationId ? { organizationId } : {}),
      },
      select: { id: true, organizationId: true, dueDate: true, dunningRuleId: true, createdAt: true, dunningPausedUntil: true },
      orderBy: { id: "asc" },
      take: ENTRY_BATCH_SIZE,
      ...(cursorId ? { cursor: { id: cursorId }, skip: 1 } : {}),
    });
    if (entries.length === 0) break;
    cursorId = entries[entries.length - 1].id;

    const candidates = entries.flatMap((entry) => {
      const ruleSteps = entry.dunningRuleId ? stepsByRule.get(entry.dunningRuleId) : undefined;
      const latest = ruleSteps ? findLatestDueStep(entry, ruleSteps, now) : null;
      return latest && ruleSteps ? [{ entry, ruleSteps, ...latest }] : [];
    });

    if (candidates.length > 0) {
      const executions = await prisma.paymentDunningExecution.findMany({
        where: { entryId: { in: candidates.map((candidate) => candidate.entry.id) }, manualKey: "" },
        select: { entryId: true, stepId: true, status: true },
      });
      // Falhou (número desconectado, por exemplo) não conta como tratado: tenta de novo.
      const executedKeys = new Set(
        executions
          .filter((execution) => execution.status !== "FAILED")
          .map((execution) => `${execution.entryId}:${execution.stepId}`),
      );

      for (const { entry, ruleSteps, step, fireAt } of candidates) {
        // Este passo ou um posterior já foi enviado, pulado ou está saindo: nada a fazer hoje.
        const isHandled = ruleSteps.some(
          (ruleStep) => ruleStep.daysOffset >= step.daysOffset && executedKeys.has(`${entry.id}:${ruleStep.id}`),
        );
        if (isHandled) continue;
        notices.push({
          entryId: entry.id,
          stepId: step.id,
          organizationId: entry.organizationId,
          fireAtMs: fireAt.getTime(),
          dueDateMs: entry.dueDate.getTime(),
        });
      }
    }

    if (entries.length < ENTRY_BATCH_SIZE) break;
  }
  return notices;
}

/** Põe na fila do Inngest os avisos devidos; o disparo (`dunning-fire`) confere tudo de novo antes de enviar. */
export async function dispatchDueDunningNotices(params: {
  now: Date;
  organizationId?: string;
  /** Botão "Rodar a régua agora": id por minuto, para tentar de novo o que falhou mais cedo no dia. */
  isManualRun?: boolean;
}): Promise<{ queued: number }> {
  const notices = await findDueDunningNotices(params);
  // Dedup do Inngest; quem impede o segundo envio do mesmo aviso é o registro criado no disparo.
  const runKey = params.isManualRun ? `run-${Math.floor(params.now.getTime() / 60_000)}` : toBrazilDay(params.now);

  for (let index = 0; index < notices.length; index += EVENTS_PER_SEND) {
    await inngest.send(
      notices.slice(index, index + EVENTS_PER_SEND).map((notice) => ({
        name: "payment/dunning.fire" as const,
        id: `dunning-sweep-${notice.entryId}-${notice.stepId}-${notice.dueDateMs}-${runKey}`,
        data: {
          entryId: notice.entryId,
          stepId: notice.stepId,
          organizationId: notice.organizationId,
          scheduledForMs: notice.fireAtMs,
          dueDateMs: notice.dueDateMs,
        },
      })),
    );
  }
  return { queued: notices.length };
}
