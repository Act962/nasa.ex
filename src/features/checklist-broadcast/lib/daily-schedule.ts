// Decide se o envio diário de um quadro está na hora. Funções puras.

import { classifyItem, toLocalDateKey } from "./checklist-message";

export interface DailyScheduleConfig {
  dailyEnabled: boolean;
  dailyTime: string;
  dailyWeekdays: number[];
  lastDailyRunOn: string | null;
}

export interface LocalClock {
  dateKey: string;
  weekday: number;
  minutesOfDay: number;
}

const WEEKDAY_BY_SHORT_NAME: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

export function parseTimeOfDay(time: string): number | null {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(time);
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

export function readLocalClock(now: Date, timeZone: string): LocalClock {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const partOf = (type: string) =>
    parts.find((part) => part.type === type)?.value ?? "";
  return {
    dateKey: toLocalDateKey(now, timeZone),
    weekday: WEEKDAY_BY_SHORT_NAME[partOf("weekday")] ?? 0,
    minutesOfDay: Number(partOf("hour")) * 60 + Number(partOf("minute")),
  };
}

// Tolerância para um tique atrasado; sem teto, ligar o envio às 15h dispararia na hora o envio das 8h.
export const MAX_DAILY_LATENESS_MINUTES = 180;

// Dispara no primeiro tique depois do horário, uma vez por dia.
export function isDailyRunDue(
  config: DailyScheduleConfig,
  clock: LocalClock,
): boolean {
  if (!config.dailyEnabled) return false;
  if (!config.dailyWeekdays.includes(clock.weekday)) return false;
  if (config.lastDailyRunOn === clock.dateKey) return false;
  const scheduledMinutes = parseTimeOfDay(config.dailyTime);
  if (scheduledMinutes === null) return false;
  const lateness = clock.minutesOfDay - scheduledMinutes;
  return lateness >= 0 && lateness <= MAX_DAILY_LATENESS_MINUTES;
}

export type DailyScope = "ATTENTION" | "PENDING";

export function shouldIncludeInDaily(
  items: Array<{ isDone: boolean; finishDate: Date | null }>,
  scope: DailyScope,
  options: { now: Date; timeZone: string; attentionWindowDays: number },
): boolean {
  const openItems = items.filter((item) => !item.isDone);
  if (openItems.length === 0) return false;
  if (scope === "PENDING") return true;
  return openItems.some((item) => {
    const status = classifyItem(item, options);
    return status === "overdue" || status === "due_soon";
  });
}
