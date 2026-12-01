/** Períodos do dashboard "Uso de IA" (spec 0155, RF-2), em dias de Brasília no formato AAAA-MM-DD. */

export type AiUsagePeriodPreset = "today" | "7d" | "30d" | "month" | "custom";

export const AI_USAGE_PERIOD_LABELS: Record<Exclude<AiUsagePeriodPreset, "custom">, string> = {
  today: "Hoje",
  "7d": "7 dias",
  "30d": "30 dias",
  month: "Este mês",
};

const SAO_PAULO_DAY_FORMAT = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" });

export function toSaoPauloDay(date: Date): string {
  return SAO_PAULO_DAY_FORMAT.format(date);
}

/** Dia que a pessoa clicou no calendário, pelos componentes locais da data (sem converter fuso). */
export function toCalendarDay(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const dayOfMonth = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${dayOfMonth}`;
}

export function addDays(day: string, amount: number): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + amount);
  return date.toISOString().slice(0, 10);
}

export function presetRange(preset: Exclude<AiUsagePeriodPreset, "custom">, now: Date = new Date()): { fromDay: string; toDay: string } {
  const today = toSaoPauloDay(now);
  if (preset === "today") return { fromDay: today, toDay: today };
  if (preset === "7d") return { fromDay: addDays(today, -6), toDay: today };
  if (preset === "30d") return { fromDay: addDays(today, -29), toDay: today };
  return { fromDay: `${today.slice(0, 8)}01`, toDay: today };
}

/** "28/11" ou "28/11/25", para eixos e rótulos. */
export function formatDayLabel(day: string, withYear = false): string {
  const [year, month, dayOfMonth] = day.split("-");
  return withYear ? `${dayOfMonth}/${month}/${year.slice(2)}` : `${dayOfMonth}/${month}`;
}

/** Variação contra o período anterior; nulo quando antes não houve uso. */
export function percentChange(current: number, previous: number): number | null {
  if (previous <= 0) return null;
  return ((current - previous) / previous) * 100;
}
