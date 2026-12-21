// Hora local no fuso da agenda sem depender de lib de datas (spec 0185): silêncio noturno e "hoje" da lista.
import "server-only";
import { DEFAULT_AGENDA_TIMEZONE } from "@/features/agenda/server/agenda-slots";

export interface LocalParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

export function getLocalParts(date: Date, timeZone = DEFAULT_AGENDA_TIMEZONE): LocalParts {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(date);
  const valueOf = (type: string) => Number(parts.find((part) => part.type === type)?.value ?? 0);
  return { year: valueOf("year"), month: valueOf("month"), day: valueOf("day"), hour: valueOf("hour"), minute: valueOf("minute"), second: valueOf("second") };
}

/** Quanto o relógio local está à frente do UTC (negativo no Brasil). */
export function getTimeZoneOffsetMs(date: Date, timeZone = DEFAULT_AGENDA_TIMEZONE): number {
  const local = getLocalParts(date, timeZone);
  const localAsUtc = Date.UTC(local.year, local.month - 1, local.day, local.hour, local.minute, local.second);
  return localAsUtc - Math.floor(date.getTime() / 1000) * 1000;
}

export function localTimeToDate(local: LocalParts, offsetMs: number): Date {
  return new Date(Date.UTC(local.year, local.month - 1, local.day, local.hour, local.minute, local.second) - offsetMs);
}

/** Início do dia local de `date` e o início do dia seguinte. */
export function getLocalDayRange(date: Date, timeZone = DEFAULT_AGENDA_TIMEZONE): { start: Date; end: Date } {
  const local = getLocalParts(date, timeZone);
  const offsetMs = getTimeZoneOffsetMs(date, timeZone);
  const midnight = { ...local, hour: 0, minute: 0, second: 0 };
  return { start: localTimeToDate(midnight, offsetMs), end: localTimeToDate({ ...midnight, day: local.day + 1 }, offsetMs) };
}
