// Cálculo do ponto (spec 0164, RF-6, RF-10, RF-11, D-5). Função pura: recebe as marcações
// válidas, o perfil e as regras de UM colaborador e devolve dia a dia e o resumo do período.

import { isNationalHoliday } from "@/features/public-calendar/utils/holidays";
import {
  MAX_SHIFT_MINUTES,
  WEEKDAY_TO_DAY_KIND,
  type DayKind,
  type RuleUnit,
  type RuleValueKind,
} from "./constants";
import { getTimeZoneOffsetMinutes, toLocalParts, toLocalPartsWithOffset } from "./zoned-time";

export interface ComputePunch {
  id: string;
  punchedAt: Date;
  dailyRateCentsSnapshot: number;
}

export interface ComputeProfile {
  timeZone: string;
  /** Jornada normal em minutos, índice do `getDay()` (0 = domingo). */
  weeklyMinutes: number[];
}

export interface ComputeRule {
  id: string;
  name: string;
  dayKind: DayKind;
  startMinute: number | null;
  endMinute: number | null;
  unit: RuleUnit;
  valueKind: RuleValueKind;
  percentBps: number | null;
  fixedCents: number | null;
}

export type DayWarning = "INCOMPLETE" | "EXTRA_WITHOUT_RULE" | "NO_BASE_HOURS";

export interface RuleLine {
  ruleId: string;
  ruleName: string;
  unit: RuleUnit;
  minutes: number;
  valueCents: number;
}

export interface DayPair {
  entryId: string;
  entryAt: string;
  exitId: string | null;
  exitAt: string | null;
}

export type JourneySource = "SCHEDULE" | "PROFILE";

export interface DayResult {
  dateKey: string;
  weekday: number;
  isHoliday: boolean;
  /** Jornada esperada do dia e de onde veio: a escala (spec 0196, D-3) ou a jornada fixa. */
  expectedMinutes: number;
  journeySource: JourneySource;
  pairs: DayPair[];
  workedMinutes: number;
  normalMinutes: number;
  extraMinutes: number;
  unvaluedExtraMinutes: number;
  extraValueCents: number;
  ruleLines: RuleLine[];
  warnings: DayWarning[];
}

export interface PeriodSummary {
  daysWorked: number;
  workedMinutes: number;
  normalMinutes: number;
  extraMinutes: number;
  unvaluedExtraMinutes: number;
  extraValueCents: number;
  incompleteDays: number;
  ruleLines: RuleLine[];
}

export interface ComputePeriodInput {
  punches: ComputePunch[];
  profile: ComputeProfile;
  rules: ComputeRule[];
  fromDateKey: string;
  toDateKey: string;
  /** Jornada esperada por dia vinda da escala (spec 0196); dia fora do mapa usa a jornada fixa. */
  scheduledMinutesByDate?: Map<string, number>;
}

interface RawPair {
  entry: ComputePunch;
  exit: ComputePunch | null;
}

const MINUTE_MS = 60000;

export function buildPairs(punches: ComputePunch[]): RawPair[] {
  const sortedPunches = [...punches].sort((first, second) => first.punchedAt.getTime() - second.punchedAt.getTime());
  const pairs: RawPair[] = [];
  let openEntry: ComputePunch | null = null;
  for (const punch of sortedPunches) {
    if (!openEntry) {
      openEntry = punch;
      continue;
    }
    const gapMinutes = (punch.punchedAt.getTime() - openEntry.punchedAt.getTime()) / MINUTE_MS;
    if (gapMinutes <= MAX_SHIFT_MINUTES) {
      pairs.push({ entry: openEntry, exit: punch });
      openEntry = null;
    } else {
      pairs.push({ entry: openEntry, exit: null });
      openEntry = punch;
    }
  }
  if (openEntry) pairs.push({ entry: openEntry, exit: null });
  return pairs;
}

export function isMinuteInRuleWindow(rule: Pick<ComputeRule, "startMinute" | "endMinute">, minuteOfDay: number): boolean {
  if (rule.startMinute == null || rule.endMinute == null || rule.startMinute === rule.endMinute) return true;
  if (rule.startMinute < rule.endMinute) return minuteOfDay >= rule.startMinute && minuteOfDay < rule.endMinute;
  return minuteOfDay >= rule.startMinute || minuteOfDay < rule.endMinute;
}

function ruleSpecificity(rule: ComputeRule): number {
  const hasWindow = rule.startMinute != null && rule.endMinute != null && rule.startMinute !== rule.endMinute;
  return (rule.dayKind === "HOLIDAY" ? 2 : 0) + (hasWindow ? 1 : 0);
}

interface DayValuation {
  dailyRateCents: number;
  baseMinutes: number;
}

function hourlyValueCents(rule: ComputeRule, valuation: DayValuation): number | null {
  if (rule.valueKind === "FIXED") return rule.fixedCents ?? 0;
  if (valuation.baseMinutes <= 0) return null;
  const dailyShare = (valuation.dailyRateCents * (rule.percentBps ?? 0)) / 10000;
  return dailyShare / (valuation.baseMinutes / 60);
}

function dayValueCents(rule: ComputeRule, valuation: DayValuation): number {
  if (rule.valueKind === "FIXED") return rule.fixedCents ?? 0;
  return (valuation.dailyRateCents * (rule.percentBps ?? 0)) / 10000;
}

/** Valor de comparação no empate (CB-7): quanto a regra paga por este minuto. */
function tieBreakValue(rule: ComputeRule, valuation: DayValuation): number {
  if (rule.unit === "PER_DAY") return dayValueCents(rule, valuation);
  return (hourlyValueCents(rule, valuation) ?? 0) / 60;
}

export function pickRuleForMinute(
  rules: ComputeRule[],
  dayKind: DayKind,
  isHoliday: boolean,
  minuteOfDay: number,
  valuation: DayValuation,
): ComputeRule | null {
  let bestRule: ComputeRule | null = null;
  let bestSpecificity = -1;
  let bestValue = -1;
  for (const rule of rules) {
    const isDayMatch = rule.dayKind === dayKind || (rule.dayKind === "HOLIDAY" && isHoliday);
    if (!isDayMatch || !isMinuteInRuleWindow(rule, minuteOfDay)) continue;
    const specificity = ruleSpecificity(rule);
    const value = tieBreakValue(rule, valuation);
    if (specificity > bestSpecificity || (specificity === bestSpecificity && value > bestValue)) {
      bestRule = rule;
      bestSpecificity = specificity;
      bestValue = value;
    }
  }
  return bestRule;
}

function computeDay(dateKey: string, dayPairs: RawPair[], input: ComputePeriodInput, holidayCache: Map<string, boolean>): DayResult {
  const isHolidayOn = (key: string) => {
    const cached = holidayCache.get(key);
    if (cached !== undefined) return cached;
    const isHoliday = isNationalHoliday(key);
    holidayCache.set(key, isHoliday);
    return isHoliday;
  };
  const weekday = toLocalParts(dayPairs[0].entry.punchedAt, input.profile.timeZone).weekday;
  const profileMinutes = input.profile.weeklyMinutes[weekday] ?? 0;
  const scheduledMinutes = input.scheduledMinutesByDate?.get(dateKey);
  const journeyMinutes = scheduledMinutes ?? profileMinutes;
  // A hora-base do adicional em % segue a jornada fixa, para a escala não mudar o valor da hora (D-3).
  const valuation: DayValuation = {
    dailyRateCents: dayPairs[0].entry.dailyRateCentsSnapshot,
    baseMinutes: profileMinutes > 0 ? profileMinutes : Math.max(0, ...input.profile.weeklyMinutes),
  };

  const minutesByRule = new Map<string, number>();
  let workedMinutes = 0;
  let unvaluedExtraMinutes = 0;
  const warnings = new Set<DayWarning>();

  for (const pair of dayPairs) {
    if (!pair.exit) {
      warnings.add("INCOMPLETE");
      continue;
    }
    const entryMs = pair.entry.punchedAt.getTime();
    const pairMinutes = Math.floor((pair.exit.punchedAt.getTime() - entryMs) / MINUTE_MS);
    const offsetMinutes = getTimeZoneOffsetMinutes(pair.entry.punchedAt, input.profile.timeZone);
    for (let minuteIndex = 0; minuteIndex < pairMinutes; minuteIndex++) {
      workedMinutes++;
      if (workedMinutes <= journeyMinutes) continue;
      const local = toLocalPartsWithOffset(entryMs + minuteIndex * MINUTE_MS, offsetMinutes);
      const rule = pickRuleForMinute(
        input.rules,
        WEEKDAY_TO_DAY_KIND[local.weekday],
        isHolidayOn(local.dateKey),
        local.minuteOfDay,
        valuation,
      );
      if (!rule) {
        unvaluedExtraMinutes++;
        continue;
      }
      minutesByRule.set(rule.id, (minutesByRule.get(rule.id) ?? 0) + 1);
    }
  }

  const ruleLines: RuleLine[] = [];
  for (const rule of input.rules) {
    const minutes = minutesByRule.get(rule.id);
    if (!minutes) continue;
    let valueCents: number;
    if (rule.unit === "PER_DAY") {
      valueCents = Math.round(dayValueCents(rule, valuation));
    } else {
      const hourly = hourlyValueCents(rule, valuation);
      if (hourly == null) warnings.add("NO_BASE_HOURS");
      valueCents = Math.round(((hourly ?? 0) * minutes) / 60);
    }
    ruleLines.push({ ruleId: rule.id, ruleName: rule.name, unit: rule.unit, minutes, valueCents });
  }
  if (unvaluedExtraMinutes > 0) warnings.add("EXTRA_WITHOUT_RULE");

  const extraMinutes = Math.max(0, workedMinutes - journeyMinutes);
  return {
    dateKey,
    weekday,
    isHoliday: isHolidayOn(dateKey),
    expectedMinutes: journeyMinutes,
    journeySource: scheduledMinutes === undefined ? "PROFILE" : "SCHEDULE",
    pairs: dayPairs.map((pair) => ({
      entryId: pair.entry.id,
      entryAt: pair.entry.punchedAt.toISOString(),
      exitId: pair.exit?.id ?? null,
      exitAt: pair.exit?.punchedAt.toISOString() ?? null,
    })),
    workedMinutes,
    normalMinutes: workedMinutes - extraMinutes,
    extraMinutes,
    unvaluedExtraMinutes,
    extraValueCents: ruleLines.reduce((sum, line) => sum + line.valueCents, 0),
    ruleLines,
    warnings: [...warnings],
  };
}

export function summarizeDays(days: DayResult[]): PeriodSummary {
  const ruleTotals = new Map<string, RuleLine>();
  for (const day of days) {
    for (const line of day.ruleLines) {
      const current = ruleTotals.get(line.ruleId);
      if (current) {
        current.minutes += line.minutes;
        current.valueCents += line.valueCents;
      } else {
        ruleTotals.set(line.ruleId, { ...line });
      }
    }
  }
  return {
    daysWorked: days.filter((day) => day.workedMinutes > 0).length,
    workedMinutes: days.reduce((sum, day) => sum + day.workedMinutes, 0),
    normalMinutes: days.reduce((sum, day) => sum + day.normalMinutes, 0),
    extraMinutes: days.reduce((sum, day) => sum + day.extraMinutes, 0),
    unvaluedExtraMinutes: days.reduce((sum, day) => sum + day.unvaluedExtraMinutes, 0),
    extraValueCents: days.reduce((sum, day) => sum + day.extraValueCents, 0),
    incompleteDays: days.filter((day) => day.warnings.includes("INCOMPLETE")).length,
    ruleLines: [...ruleTotals.values()],
  };
}

/**
 * As marcações devem cobrir um dia antes de `fromDateKey` (turno da noite anterior que
 * fecha no dia 1) e até 16 h depois de `toDateKey`. Só entram dias de entrada dentro do período.
 */
export function computePeriod(input: ComputePeriodInput): { days: DayResult[]; summary: PeriodSummary } {
  const pairsByDay = new Map<string, RawPair[]>();
  for (const pair of buildPairs(input.punches)) {
    const dateKey = toLocalParts(pair.entry.punchedAt, input.profile.timeZone).dateKey;
    if (dateKey < input.fromDateKey || dateKey > input.toDateKey) continue;
    const dayPairs = pairsByDay.get(dateKey) ?? [];
    dayPairs.push(pair);
    pairsByDay.set(dateKey, dayPairs);
  }
  const holidayCache = new Map<string, boolean>();
  const days = [...pairsByDay.entries()]
    .sort(([firstKey], [secondKey]) => firstKey.localeCompare(secondKey))
    .map(([dateKey, dayPairs]) => computeDay(dateKey, dayPairs, input, holidayCache));
  return { days, summary: summarizeDays(days) };
}
