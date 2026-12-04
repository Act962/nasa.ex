// Regras fixas do app Ponto (spec 0164).

export const TIME_CLOCK_APP_KEY = "ponto";

/** Saída mais longe que isso da entrada não fecha o par: a entrada fica sem saída (dia incompleto). */
export const MAX_SHIFT_MINUTES = 16 * 60;

/** Segunda marcação do mesmo colaborador dentro desta janela é recusada (CB-1). */
export const DUPLICATE_PUNCH_WINDOW_SECONDS = 60;

/** Precisão pior que isso marca a posição como imprecisa (CB-4). */
export const IMPRECISE_LOCATION_METERS = 500;

export const DEFAULT_TIME_ZONE = "America/Sao_Paulo";

export const MINUTES_PER_DAY = 24 * 60;

export const DAY_KINDS = [
  "MONDAY",
  "TUESDAY",
  "WEDNESDAY",
  "THURSDAY",
  "FRIDAY",
  "SATURDAY",
  "SUNDAY",
  "HOLIDAY",
] as const;

export type DayKind = (typeof DAY_KINDS)[number];

export const DAY_KIND_LABELS: Record<DayKind, string> = {
  MONDAY: "Segunda",
  TUESDAY: "Terça",
  WEDNESDAY: "Quarta",
  THURSDAY: "Quinta",
  FRIDAY: "Sexta",
  SATURDAY: "Sábado",
  SUNDAY: "Domingo",
  HOLIDAY: "Feriado",
};

/** Índice do `Date.getDay()` (0 = domingo) → dia da regra. */
export const WEEKDAY_TO_DAY_KIND: DayKind[] = [
  "SUNDAY",
  "MONDAY",
  "TUESDAY",
  "WEDNESDAY",
  "THURSDAY",
  "FRIDAY",
  "SATURDAY",
];

export const RULE_UNITS = ["PER_HOUR", "PER_DAY"] as const;
export type RuleUnit = (typeof RULE_UNITS)[number];

export const RULE_VALUE_KINDS = ["PERCENT_OF_DAILY", "FIXED"] as const;
export type RuleValueKind = (typeof RULE_VALUE_KINDS)[number];

export const RULE_UNIT_LABELS: Record<RuleUnit, string> = {
  PER_HOUR: "por hora extra",
  PER_DAY: "por dia",
};

export const RULE_VALUE_KIND_LABELS: Record<RuleValueKind, string> = {
  PERCENT_OF_DAILY: "% da diária",
  FIXED: "valor fixo",
};
