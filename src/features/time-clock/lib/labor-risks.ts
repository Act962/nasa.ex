// Riscos trabalhistas do Ponto (spec 0197): férias vencidas, folgas não dadas e jornada extrapolada.
// Funções puras: recebem o que já está no banco e devolvem o retrato de agora (D-3).

import type { DayResult } from "./compute-period";
import { LAW_LIMITS, mondayOfDateKey, type ScheduleShift } from "./schedule";
import { addDaysToDateKey, weekdayOfDateKey } from "./zoned-time";

export const VACATION_DAYS_PER_PERIOD = 30;
export const VACATION_DUE_SOON_DAYS = 60;
/** Dias antes do mês que o cálculo de folgas precisa olhar (sequência de 7 dias e 3 domingos seguidos). */
export const RISK_LOOKBACK_DAYS = 21;

const MAX_OVERTIME_PER_DAY_MINUTES = 2 * 60;
const MAX_WORKED_PER_DAY_MINUTES = 10 * 60;
const MAX_DAYS_IN_A_ROW = 6;

export type VacationStatus = "OVERDUE" | "DUE_SOON" | "OK" | "NO_ADMISSION";

export interface VacationPeriod {
  acquisitionStartKey: string;
  acquisitionEndKey: string;
  /** Último dia para dar as férias deste período (período concessivo, CLT art. 134). */
  concessionEndKey: string;
  takenDays: number;
  remainingDays: number;
  status: Exclude<VacationStatus, "NO_ADMISSION">;
}

export interface VacationSummary {
  status: VacationStatus;
  /** Períodos completos ainda com saldo, do mais antigo ao mais novo. */
  openPeriods: VacationPeriod[];
  remainingDays: number;
  nextDeadlineKey: string | null;
}

export interface VacationInput {
  admissionDateKey: string | null;
  settledThroughKey: string | null;
  vacationDateKeys: string[];
  todayKey: string;
}

/** Soma anos a uma data; 29/02 em ano não bissexto vira 28/02 (CB-2). */
export function addYearsToDateKey(dateKey: string, years: number): string {
  const [year, month, day] = dateKey.split("-").map(Number);
  const targetYear = year + years;
  const lastDayOfMonth = new Date(Date.UTC(targetYear, month, 0)).getUTCDate();
  return `${targetYear}-${String(month).padStart(2, "0")}-${String(Math.min(day, lastDayOfMonth)).padStart(2, "0")}`;
}

const STATUS_WEIGHT: Record<VacationStatus, number> = { OVERDUE: 3, DUE_SOON: 2, OK: 1, NO_ADMISSION: 0 };

/** Saldo e prazo de férias (RF-5). Os dias marcados como Férias abatem do período mais antigo em aberto (CB-3). */
export function summarizeVacations(input: VacationInput): VacationSummary {
  if (!input.admissionDateKey) return { status: "NO_ADMISSION", openPeriods: [], remainingDays: 0, nextDeadlineKey: null };

  const admissionKey = input.admissionDateKey;
  const dueSoonLimitKey = addDaysToDateKey(input.todayKey, VACATION_DUE_SOON_DAYS);
  let availableVacationDays = input.vacationDateKeys.filter(
    (dateKey) => dateKey >= admissionKey && (!input.settledThroughKey || dateKey > input.settledThroughKey),
  ).length;

  const openPeriods: VacationPeriod[] = [];
  for (let periodIndex = 1; ; periodIndex++) {
    const acquisitionEndKey = addDaysToDateKey(addYearsToDateKey(admissionKey, periodIndex), -1);
    if (acquisitionEndKey >= input.todayKey) break;
    if (input.settledThroughKey && acquisitionEndKey <= input.settledThroughKey) continue;
    const takenDays = Math.min(VACATION_DAYS_PER_PERIOD, availableVacationDays);
    availableVacationDays -= takenDays;
    const remainingDays = VACATION_DAYS_PER_PERIOD - takenDays;
    if (remainingDays === 0) continue;
    const concessionEndKey = addDaysToDateKey(addYearsToDateKey(admissionKey, periodIndex + 1), -1);
    openPeriods.push({
      acquisitionStartKey: addYearsToDateKey(admissionKey, periodIndex - 1),
      acquisitionEndKey,
      concessionEndKey,
      takenDays,
      remainingDays,
      status: concessionEndKey < input.todayKey ? "OVERDUE" : concessionEndKey <= dueSoonLimitKey ? "DUE_SOON" : "OK",
    });
  }

  const status = openPeriods.reduce<VacationStatus>(
    (worst, period) => (STATUS_WEIGHT[period.status] > STATUS_WEIGHT[worst] ? period.status : worst),
    "OK",
  );
  return {
    status,
    openPeriods,
    remainingDays: openPeriods.reduce((sum, period) => sum + period.remainingDays, 0),
    nextDeadlineKey: openPeriods.find((period) => period.status !== "OVERDUE")?.concessionEndKey ?? null,
  };
}

export type RestRiskCode = "SEVEN_DAYS_IN_A_ROW" | "SUNDAY_ROTATION" | "HOLIDAY_WORKED" | "WORKED_ON_DAY_OFF" | "WORKED_ON_VACATION";
export type JourneyRiskCode = "OVERTIME_OVER_2H" | "WORKED_OVER_10H" | "WEEK_OVER_44H" | "SHORT_BREAK" | "SHORT_REST";
export type LaborRiskCode = RestRiskCode | JourneyRiskCode;

export interface LaborRisk {
  code: LaborRiskCode;
  dateKey: string;
}

export const REST_RISK_CODES: RestRiskCode[] = [
  "SEVEN_DAYS_IN_A_ROW",
  "SUNDAY_ROTATION",
  "HOLIDAY_WORKED",
  "WORKED_ON_DAY_OFF",
  "WORKED_ON_VACATION",
];

export const LABOR_RISK_TEXT: Record<LaborRiskCode, string> = {
  SEVEN_DAYS_IN_A_ROW: "7 dias seguidos com batida, sem folga de 24 h (CLT art. 67)",
  SUNDAY_ROTATION: "Domingo trabalhado pela 4ª semana seguida (Lei 10.101/2000, art. 6º)",
  HOLIDAY_WORKED: "Feriado trabalhado: precisa de folga compensatória ou pagamento em dobro (Lei 605/49, art. 9º)",
  WORKED_ON_DAY_OFF: "Trabalhou no dia de folga da escala",
  WORKED_ON_VACATION: "Bateu ponto durante as férias",
  OVERTIME_OVER_2H: "Mais de 2 h extras no dia (CLT art. 59)",
  WORKED_OVER_10H: "Mais de 10 h trabalhadas no dia",
  WEEK_OVER_44H: "Mais de 44 h trabalhadas na semana (Constituição, art. 7º, XIII)",
  SHORT_BREAK: "Intervalo menor que o mínimo: 1 h acima de 6 h, 15 min de 4 a 6 h (CLT art. 71)",
  SHORT_REST: "Menos de 11 h de descanso entre um dia e outro (CLT art. 66)",
};

export interface LaborRiskInput {
  /** Dias calculados pelo `computePeriod` desde `RISK_LOOKBACK_DAYS` antes do mês. */
  days: DayResult[];
  shiftByDate: Map<string, ScheduleShift>;
  fromDateKey: string;
  toDateKey: string;
}

function minimumBreakFor(workedMinutes: number): number {
  if (workedMinutes > LAW_LIMITS.longShiftMinutes) return LAW_LIMITS.longShiftBreakMinutes;
  if (workedMinutes > LAW_LIMITS.shortShiftMinutes) return LAW_LIMITS.shortShiftBreakMinutes;
  return 0;
}

function minutesBetween(fromIso: string, toIso: string): number {
  return Math.floor((new Date(toIso).getTime() - new Date(fromIso).getTime()) / 60000);
}

function isComplete(day: DayResult): boolean {
  return day.pairs.length > 0 && !day.warnings.includes("INCOMPLETE");
}

/** Maior pausa entre uma saída e a entrada seguinte no mesmo dia; um par só = sem intervalo. */
function longestBreakMinutes(day: DayResult): number {
  let longest = 0;
  for (let index = 1; index < day.pairs.length; index++) {
    const previousExit = day.pairs[index - 1].exitAt;
    if (previousExit) longest = Math.max(longest, minutesBetween(previousExit, day.pairs[index].entryAt));
  }
  return longest;
}

/** O que aconteceu nas batidas de UM colaborador (RF-6, RF-7). Só devolve ocorrências dentro do mês. */
export function findLaborRisks(input: LaborRiskInput): LaborRisk[] {
  const risks: LaborRisk[] = [];
  const isInMonth = (dateKey: string) => dateKey >= input.fromDateKey && dateKey <= input.toDateKey;
  const pushRisk = (code: LaborRiskCode, dateKey: string) => {
    if (isInMonth(dateKey)) risks.push({ code, dateKey });
  };

  const sortedDays = [...input.days].sort((first, second) => first.dateKey.localeCompare(second.dateKey));
  const workedDays = sortedDays.filter((day) => day.pairs.length > 0);
  const dayByDate = new Map(workedDays.map((day) => [day.dateKey, day]));

  for (const day of workedDays) {
    const shiftKind = input.shiftByDate.get(day.dateKey)?.kind;
    if (shiftKind === "OFF") pushRisk("WORKED_ON_DAY_OFF", day.dateKey);
    if (shiftKind === "VACATION") pushRisk("WORKED_ON_VACATION", day.dateKey);
    if (day.isHoliday) pushRisk("HOLIDAY_WORKED", day.dateKey);
    if (!isComplete(day)) continue;
    if (day.extraMinutes > MAX_OVERTIME_PER_DAY_MINUTES) pushRisk("OVERTIME_OVER_2H", day.dateKey);
    if (day.workedMinutes > MAX_WORKED_PER_DAY_MINUTES) pushRisk("WORKED_OVER_10H", day.dateKey);
    if (longestBreakMinutes(day) < minimumBreakFor(day.workedMinutes)) pushRisk("SHORT_BREAK", day.dateKey);

    const previousDay = dayByDate.get(addDaysToDateKey(day.dateKey, -1));
    const previousExit = previousDay && isComplete(previousDay) ? previousDay.pairs[previousDay.pairs.length - 1].exitAt : null;
    if (previousExit && minutesBetween(previousExit, day.pairs[0].entryAt) < LAW_LIMITS.restBetweenDaysMinutes) {
      pushRisk("SHORT_REST", day.dateKey);
    }
  }

  const weeklyMinutes = new Map<string, number>();
  for (const day of workedDays) {
    const monday = mondayOfDateKey(day.dateKey);
    weeklyMinutes.set(monday, (weeklyMinutes.get(monday) ?? 0) + day.workedMinutes);
  }
  for (const [monday, minutes] of weeklyMinutes) {
    if (minutes <= LAW_LIMITS.weeklyMinutes) continue;
    const sunday = addDaysToDateKey(monday, 6);
    if (sunday < input.fromDateKey || monday > input.toDateKey) continue;
    risks.push({ code: "WEEK_OVER_44H", dateKey: monday < input.fromDateKey ? input.fromDateKey : monday });
  }

  let daysInARow = 0;
  let previousWorkedKey: string | null = null;
  for (const day of workedDays) {
    daysInARow = previousWorkedKey && addDaysToDateKey(previousWorkedKey, 1) === day.dateKey ? daysInARow + 1 : 1;
    previousWorkedKey = day.dateKey;
    if (daysInARow === MAX_DAYS_IN_A_ROW + 1) pushRisk("SEVEN_DAYS_IN_A_ROW", day.dateKey);
  }

  let sundaysInARow = 0;
  let previousSundayKey: string | null = null;
  for (const day of workedDays) {
    if (weekdayOfDateKey(day.dateKey) !== 0) continue;
    sundaysInARow = previousSundayKey && addDaysToDateKey(previousSundayKey, 7) === day.dateKey ? sundaysInARow + 1 : 1;
    previousSundayKey = day.dateKey;
    if (sundaysInARow > LAW_LIMITS.maxSundaysWorkedInARow) pushRisk("SUNDAY_ROTATION", day.dateKey);
  }

  return risks.sort((first, second) => first.dateKey.localeCompare(second.dateKey));
}

export function isRestRisk(code: LaborRiskCode): code is RestRiskCode {
  return (REST_RISK_CODES as string[]).includes(code);
}
