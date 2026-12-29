// Escala de trabalho do Ponto (spec 0196): jornada do dia, gerador 5x2 e avisos da CLT.
// Funções puras, usadas pela tela, pelas procedures e pelo script de conferência.

import { isNationalHoliday } from "@/features/public-calendar/utils/holidays";
import { MINUTES_PER_DAY } from "./constants";
import { addDaysToDateKey, weekdayOfDateKey } from "./zoned-time";

export type ShiftKind = "WORK" | "OFF" | "VACATION";

export interface ScheduleShift {
  dateKey: string;
  kind: ShiftKind;
  startMinute: number | null;
  endMinute: number | null;
  breakMinutes: number;
}

/** Limites da CLT usados nos avisos (D-4). */
export const LAW_LIMITS = {
  dailyMinutes: 8 * 60,
  /** Com compensação semanal (o 5x2 de 8h48), o dia pode ir até 10 h se a semana fecha em 44 h. */
  compensatedDailyMinutes: 10 * 60,
  weeklyMinutes: 44 * 60,
  longShiftMinutes: 6 * 60,
  longShiftBreakMinutes: 60,
  shortShiftMinutes: 4 * 60,
  shortShiftBreakMinutes: 15,
  restBetweenDaysMinutes: 11 * 60,
  weeklyRestMinutes: 24 * 60,
  /** Folga num domingo a cada 3 semanas: dois seguidos de trabalho são o máximo, o 3º já descumpre. */
  maxSundaysWorkedInARow: 2,
} as const;

export type LawWarningCode =
  | "DAILY_LIMIT"
  | "WEEKLY_LIMIT"
  | "SHORT_BREAK"
  | "SHORT_REST"
  | "NO_WEEKLY_REST"
  | "SUNDAY_ROTATION";

export interface LawWarning {
  code: LawWarningCode;
  /** Dia em que o aviso aparece (na semana, a segunda-feira). */
  dateKey: string;
  message: string;
}

export const LAW_WARNING_TEXT: Record<LawWarningCode, string> = {
  DAILY_LIMIT: "Mais de 8 h no dia sem compensação na semana, ou mais de 10 h mesmo com compensação (CLT arts. 58 e 59).",
  WEEKLY_LIMIT: "Mais de 44 h na semana (Constituição, art. 7º, XIII).",
  SHORT_BREAK: "Intervalo menor que o mínimo: 1 h acima de 6 h de trabalho, 15 min de 4 a 6 h (CLT art. 71).",
  SHORT_REST: "Menos de 11 h de descanso desde a saída do dia anterior (CLT art. 66).",
  NO_WEEKLY_REST: "Semana sem folga de 24 h seguidas (CLT art. 67).",
  SUNDAY_ROTATION: "No comércio, o domingo de folga deve vir ao menos a cada 3 semanas (Lei 10.101/2000, art. 6º).",
};

export const LAW_NOTICE =
  "Os avisos seguem a CLT. A convenção coletiva da sua categoria pode permitir outros limites.";

/** Duração do turno com o intervalo incluso; saída menor que a entrada atravessa a meia-noite. */
export function shiftSpanMinutes(startMinute: number, endMinute: number): number {
  return endMinute > startMinute ? endMinute - startMinute : endMinute + MINUTES_PER_DAY - startMinute;
}

/** Jornada esperada do dia: saída − entrada − intervalo; folga e férias = 0. */
export function shiftWorkMinutes(shift: Pick<ScheduleShift, "kind" | "startMinute" | "endMinute" | "breakMinutes">): number {
  if (shift.kind !== "WORK" || shift.startMinute == null || shift.endMinute == null) return 0;
  return Math.max(0, shiftSpanMinutes(shift.startMinute, shift.endMinute) - shift.breakMinutes);
}

/** Mensagem de erro ao salvar um dia de trabalho, ou null se está válido (CB-3). */
export function validateWorkShift(startMinute: number, endMinute: number, breakMinutes: number): string | null {
  if (startMinute === endMinute) return "A saída precisa ser diferente da entrada.";
  if (breakMinutes < 0) return "O intervalo não pode ser negativo.";
  if (breakMinutes >= shiftSpanMinutes(startMinute, endMinute)) return "O intervalo precisa ser menor que o turno.";
  return null;
}

/** Segunda-feira da semana do dia (semana de segunda a domingo). */
export function mondayOfDateKey(dateKey: string): string {
  const weekday = weekdayOfDateKey(dateKey);
  return addDaysToDateKey(dateKey, weekday === 0 ? -6 : 1 - weekday);
}

function minimumBreakFor(workSpanMinutes: number): number {
  if (workSpanMinutes > LAW_LIMITS.longShiftMinutes) return LAW_LIMITS.longShiftBreakMinutes;
  if (workSpanMinutes > LAW_LIMITS.shortShiftMinutes) return LAW_LIMITS.shortShiftBreakMinutes;
  return 0;
}

interface ShiftInstant {
  dateKey: string;
  startAbsolute: number;
  endAbsolute: number;
}

function dayIndex(dateKey: string): number {
  const [year, month, day] = dateKey.split("-").map(Number);
  return Math.round(Date.UTC(year, month - 1, day) / 86400000);
}

function toInstant(shift: ScheduleShift): ShiftInstant | null {
  if (shift.kind !== "WORK" || shift.startMinute == null || shift.endMinute == null) return null;
  const startAbsolute = dayIndex(shift.dateKey) * MINUTES_PER_DAY + shift.startMinute;
  return {
    dateKey: shift.dateKey,
    startAbsolute,
    endAbsolute: startAbsolute + shiftSpanMinutes(shift.startMinute, shift.endMinute),
  };
}

/**
 * Avisos da lei para a escala de UM colaborador (RF-7). Passe as semanas inteiras das pontas do
 * período (CB-9); dia sem escala conta como sem informação, não como folga nem como trabalho.
 */
export function checkScheduleAgainstLaw(shifts: ScheduleShift[]): LawWarning[] {
  const warnings: LawWarning[] = [];
  const pushWarning = (code: LawWarningCode, dateKey: string) =>
    warnings.push({ code, dateKey, message: LAW_WARNING_TEXT[code] });

  const sortedShifts = [...shifts].sort((first, second) => first.dateKey.localeCompare(second.dateKey));
  const shiftByDate = new Map(sortedShifts.map((shift) => [shift.dateKey, shift]));

  const weeklyMinutesByMonday = new Map<string, number>();
  for (const shift of sortedShifts) {
    const monday = mondayOfDateKey(shift.dateKey);
    weeklyMinutesByMonday.set(monday, (weeklyMinutesByMonday.get(monday) ?? 0) + shiftWorkMinutes(shift));
  }

  for (const shift of sortedShifts) {
    if (shift.kind !== "WORK" || shift.startMinute == null || shift.endMinute == null) continue;
    const workMinutes = shiftWorkMinutes(shift);
    const isCompensatedWeek = (weeklyMinutesByMonday.get(mondayOfDateKey(shift.dateKey)) ?? 0) <= LAW_LIMITS.weeklyMinutes;
    const dailyLimit = isCompensatedWeek ? LAW_LIMITS.compensatedDailyMinutes : LAW_LIMITS.dailyMinutes;
    if (workMinutes > dailyLimit) pushWarning("DAILY_LIMIT", shift.dateKey);
    const spanMinutes = shiftSpanMinutes(shift.startMinute, shift.endMinute);
    if (shift.breakMinutes < minimumBreakFor(spanMinutes - shift.breakMinutes)) pushWarning("SHORT_BREAK", shift.dateKey);
  }

  const instants = sortedShifts.map(toInstant).filter((instant): instant is ShiftInstant => instant !== null);
  for (let index = 1; index < instants.length; index++) {
    const previous = instants[index - 1];
    const current = instants[index];
    if (dayIndex(current.dateKey) - dayIndex(previous.dateKey) !== 1) continue;
    if (current.startAbsolute - previous.endAbsolute < LAW_LIMITS.restBetweenDaysMinutes) {
      pushWarning("SHORT_REST", current.dateKey);
    }
  }

  const mondays = [...new Set(sortedShifts.map((shift) => mondayOfDateKey(shift.dateKey)))].sort();
  for (const monday of mondays) {
    const weekDateKeys = Array.from({ length: 7 }, (_, offset) => addDaysToDateKey(monday, offset));
    const weekShifts = weekDateKeys.map((dateKey) => shiftByDate.get(dateKey));
    const weeklyMinutes = weekShifts.reduce((sum, shift) => sum + (shift ? shiftWorkMinutes(shift) : 0), 0);
    if (weeklyMinutes > LAW_LIMITS.weeklyMinutes) pushWarning("WEEKLY_LIMIT", monday);
    const isWeekFullyScheduled = weekShifts.every((shift) => shift !== undefined);
    if (isWeekFullyScheduled && !hasWeeklyRest(weekDateKeys, shiftByDate)) pushWarning("NO_WEEKLY_REST", monday);
  }

  let sundaysWorkedInARow = 0;
  let previousSunday: string | null = null;
  for (const shift of sortedShifts) {
    if (weekdayOfDateKey(shift.dateKey) !== 0) continue;
    const isFollowingSunday = previousSunday !== null && addDaysToDateKey(previousSunday, 7) === shift.dateKey;
    if (!isFollowingSunday) sundaysWorkedInARow = 0;
    previousSunday = shift.dateKey;
    sundaysWorkedInARow = shift.kind === "WORK" ? sundaysWorkedInARow + 1 : 0;
    if (sundaysWorkedInARow > LAW_LIMITS.maxSundaysWorkedInARow) pushWarning("SUNDAY_ROTATION", shift.dateKey);
  }

  return warnings;
}

/** Há 24 h seguidas sem trabalho dentro da semana (contando a saída do domingo anterior)? */
function hasWeeklyRest(weekDateKeys: string[], shiftByDate: Map<string, ScheduleShift>): boolean {
  const weekStart = dayIndex(weekDateKeys[0]) * MINUTES_PER_DAY;
  const weekEnd = weekStart + 7 * MINUTES_PER_DAY;
  const busyRanges = [addDaysToDateKey(weekDateKeys[0], -1), ...weekDateKeys]
    .map((dateKey) => shiftByDate.get(dateKey))
    .map((shift) => (shift ? toInstant(shift) : null))
    .filter((instant): instant is ShiftInstant => instant !== null)
    .map((instant) => [Math.max(instant.startAbsolute, weekStart), Math.min(instant.endAbsolute, weekEnd)] as const)
    .filter(([start, end]) => end > start);
  let freeFrom = weekStart;
  for (const [start, end] of busyRanges) {
    if (start - freeFrom >= LAW_LIMITS.weeklyRestMinutes) return true;
    freeFrom = Math.max(freeFrom, end);
  }
  return weekEnd - freeFrom >= LAW_LIMITS.weeklyRestMinutes;
}

export interface GeneratePatternInput {
  fromDateKey: string;
  toDateKey: string;
  startMinute: number;
  endMinute: number;
  breakMinutes: number;
  /** Dias de folga da semana, índice do `getDay()` (0 = domingo). */
  offWeekdays: number[];
  holidayAsOff: boolean;
}

/** Dias que o "Gerar mês 5x2" grava (RF-5, RF-6). Quem decide o que já existe é a procedure. */
export function buildPatternShifts(input: GeneratePatternInput): ScheduleShift[] {
  const shifts: ScheduleShift[] = [];
  for (let dateKey = input.fromDateKey; dateKey <= input.toDateKey; dateKey = addDaysToDateKey(dateKey, 1)) {
    const isOff =
      input.offWeekdays.includes(weekdayOfDateKey(dateKey)) || (input.holidayAsOff && isNationalHoliday(dateKey));
    shifts.push(
      isOff
        ? { dateKey, kind: "OFF", startMinute: null, endMinute: null, breakMinutes: 0 }
        : {
            dateKey,
            kind: "WORK",
            startMinute: input.startMinute,
            endMinute: input.endMinute,
            breakMinutes: input.breakMinutes,
          },
    );
  }
  return shifts;
}

/** Jornadas prontas do gerador (RF-5): 8h48 seg–sex = 44 h; 8 h seg–sex = 40 h. */
export const PATTERN_PRESETS = [
  { id: "44h", label: "8h48 por dia (44 h na semana)", startMinute: 8 * 60, endMinute: 17 * 60 + 48, breakMinutes: 60 },
  { id: "40h", label: "8 h por dia (40 h na semana)", startMinute: 8 * 60, endMinute: 17 * 60, breakMinutes: 60 },
] as const;
