// Conversões de horário pelo fuso da empresa sem lib extra. O Brasil não tem horário
// de verão desde 2019, mas o deslocamento é lido do Intl a cada instante, então segue certo
// se isso mudar.

export interface LocalParts {
  dateKey: string;
  weekday: number;
  minuteOfDay: number;
}

const formatterCache = new Map<string, Intl.DateTimeFormat>();

function getFormatter(timeZone: string): Intl.DateTimeFormat {
  const cached = formatterCache.get(timeZone);
  if (cached) return cached;
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
  formatterCache.set(timeZone, formatter);
  return formatter;
}

export function getTimeZoneOffsetMinutes(instant: Date, timeZone: string): number {
  const parts = getFormatter(timeZone).formatToParts(instant);
  const readPart = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((part) => part.type === type)?.value ?? 0);
  const localAsUtcMs = Date.UTC(
    readPart("year"),
    readPart("month") - 1,
    readPart("day"),
    readPart("hour"),
    readPart("minute"),
    readPart("second"),
  );
  const instantWithoutMs = Math.floor(instant.getTime() / 1000) * 1000;
  return Math.round((localAsUtcMs - instantWithoutMs) / 60000);
}

/** Partes locais de um instante, dado o deslocamento já conhecido (evita Intl por minuto). */
export function toLocalPartsWithOffset(instantMs: number, offsetMinutes: number): LocalParts {
  const local = new Date(instantMs + offsetMinutes * 60000);
  return {
    dateKey: local.toISOString().slice(0, 10),
    weekday: local.getUTCDay(),
    minuteOfDay: local.getUTCHours() * 60 + local.getUTCMinutes(),
  };
}

export function toLocalParts(instant: Date, timeZone: string): LocalParts {
  return toLocalPartsWithOffset(instant.getTime(), getTimeZoneOffsetMinutes(instant, timeZone));
}

/** Instante UTC de uma data/hora local ("2026-12-05", 480 = 08:00) no fuso informado. */
export function localToUtc(dateKey: string, minuteOfDay: number, timeZone: string): Date {
  const [year, month, day] = dateKey.split("-").map(Number);
  const localAsUtcMs = Date.UTC(year, month - 1, day, 0, minuteOfDay);
  const firstGuess = new Date(localAsUtcMs - getTimeZoneOffsetMinutes(new Date(localAsUtcMs), timeZone) * 60000);
  return new Date(localAsUtcMs - getTimeZoneOffsetMinutes(firstGuess, timeZone) * 60000);
}

export function addDaysToDateKey(dateKey: string, days: number): string {
  const [year, month, day] = dateKey.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}

export function weekdayOfDateKey(dateKey: string): number {
  const [year, month, day] = dateKey.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}

/** "2026-12" → primeiro e último dia do mês. */
export function monthRange(monthKey: string): { fromDateKey: string; toDateKey: string } {
  const [year, month] = monthKey.split("-").map(Number);
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return {
    fromDateKey: `${monthKey}-01`,
    toDateKey: `${monthKey}-${String(lastDay).padStart(2, "0")}`,
  };
}

export function formatMinutesAsClock(minuteOfDay: number): string {
  const hours = Math.floor(minuteOfDay / 60) % 24;
  const minutes = minuteOfDay % 60;
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
}

/** "08:30" → 510. Fim de faixa "23:59" ou "00:00" vira 1440 (meia-noite, fim exclusivo). */
export function parseClockToMinutes(clock: string, isRangeEnd = false): number | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(clock.trim());
  if (!match) return null;
  const minutes = Number(match[1]) * 60 + Number(match[2]);
  if (minutes < 0 || minutes >= 24 * 60) return null;
  if (isRangeEnd && (minutes === 0 || minutes === 24 * 60 - 1)) return 24 * 60;
  return minutes;
}

export function formatDurationMinutes(totalMinutes: number): string {
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return `${hours}h${String(minutes).padStart(2, "0")}`;
}

/** "2026-12" + 1 → "2027-01". */
export function shiftMonthKey(monthKey: string, delta: number): string {
  const [year, month] = monthKey.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1 + delta, 1)).toISOString().slice(0, 7);
}

/** "2026-12" → "dezembro de 2026". */
export function formatMonthLabel(monthKey: string): string {
  const [year, month] = monthKey.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, 1)).toLocaleDateString("pt-BR", { timeZone: "UTC", month: "long", year: "numeric" });
}
