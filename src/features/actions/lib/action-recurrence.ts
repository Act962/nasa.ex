import { addDays, addOneMonth, dateBRT, daysInMonth, fromBRT, timeBRT } from "@/lib/reminder-recurrence";

// Datas da ação que se repete (spec 0203). Função pura: sem banco, conferida por scripts/action-recurrence-qa-check.ts.

export const ACTION_RECURRENCES = ["DAILY", "WEEKDAYS", "WEEKLY", "BIWEEKLY", "MONTHLY"] as const;
export type ActionRecurrenceValue = (typeof ACTION_RECURRENCES)[number];

export const ACTION_RECURRENCE_LABEL: Record<ActionRecurrenceValue, string> = {
  DAILY: "Todo dia",
  WEEKDAYS: "Dias úteis",
  WEEKLY: "Toda semana",
  BIWEEKLY: "A cada 15 dias",
  MONTHLY: "Todo mês",
};

const MAX_STEPS = 1000;

function weekdayOf(localDate: string): number {
  const [year, month, day] = localDate.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}

function stepOnce(localDate: string, recurrence: ActionRecurrenceValue, anchorDay: number): string {
  switch (recurrence) {
    case "DAILY":
      return addDays(localDate, 1);
    case "WEEKDAYS": {
      let next = addDays(localDate, 1);
      while (weekdayOf(next) === 0 || weekdayOf(next) === 6) next = addDays(next, 1);
      return next;
    }
    case "WEEKLY":
      return addDays(localDate, 7);
    case "BIWEEKLY":
      return addDays(localDate, 14);
    case "MONTHLY": {
      // O dia da série manda: "todo dia 31" volta a 31 depois de fevereiro, em vez de ficar preso no 28.
      const [year, month] = addOneMonth(localDate).split("-");
      const day = Math.min(anchorDay, daysInMonth(`${year}-${month}-01`));
      return `${year}-${month}-${String(day).padStart(2, "0")}`;
    }
  }
}

/**
 * Dia do mês que a série "todo mês" segue. Vale o dia da ação concluída, então mudar a entrega muda as próximas.
 * Só quando ela caiu no último dia do mês (28/02, 30/04) o dia pode ter sido encurtado: aí vale o das anteriores.
 */
export function resolveMonthlyAnchorDay(dueDate: Date, previousDueDates: readonly Date[]): number {
  let anchorDay = 0;
  for (const date of [dueDate, ...previousDueDates]) {
    const localDate = dateBRT(date);
    const day = Number(localDate.slice(8, 10));
    anchorDay = Math.max(anchorDay, day);
    if (day !== daysInMonth(localDate)) break;
  }
  return anchorDay;
}

/**
 * Próxima data de entrega a partir da entrega da ação concluída (RF-4).
 * Se a data já passou, pula para a primeira data futura. Devolve `null` quando passa do "Até" (RF-7).
 */
export function computeNextDueDate(params: {
  recurrence: ActionRecurrenceValue;
  dueDate: Date;
  /** Dia do mês que a série segue (só para "todo mês"), de `resolveMonthlyAnchorDay`. */
  anchorDay?: number;
  endsAt?: Date | null;
  now?: Date;
}): Date | null {
  const localTime = timeBRT(params.dueDate);
  const today = dateBRT(params.now ?? new Date());
  let localDate = dateBRT(params.dueDate);
  const anchorDay = params.anchorDay ?? Number(localDate.slice(8, 10));
  for (let step = 0; step < MAX_STEPS; step += 1) {
    localDate = stepOnce(localDate, params.recurrence, anchorDay);
    if (localDate > today) break;
  }
  const next = fromBRT(localDate, localTime);
  if (params.endsAt && dateBRT(next) > dateBRT(params.endsAt)) return null;
  return next;
}

/** Data de início anda o mesmo tanto que a de entrega (RF-4). */
export function shiftByDelta(date: Date | null, previousDue: Date, nextDue: Date): Date | null {
  if (!date) return null;
  return new Date(date.getTime() + (nextDue.getTime() - previousDue.getTime()));
}
