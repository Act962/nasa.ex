// Regras compartilhadas dos lembretes personalizados do FlowAstro (spec 0188), usadas na tela e no servidor.

export const CUSTOM_REMINDER_VARIABLES = [
  { key: "nome", label: "Nome", example: "Ana" },
  { key: "data", label: "Data", example: "22/12" },
  { key: "hora", label: "Hora", example: "08:30" },
] as const;

export type CustomReminderVariableKey =
  (typeof CUSTOM_REMINDER_VARIABLES)[number]["key"];
export type CustomReminderValues = Record<CustomReminderVariableKey, string>;

export const MAX_CUSTOM_REMINDER_RECIPIENTS = 10;

export const RECURRENCE_LABELS = {
  ONCE: "Uma vez",
  WEEKLY: "Toda semana",
  BIWEEKLY: "A cada 15 dias",
  MONTHLY: "Todo mês",
} as const;

export type CustomReminderRecurrence = keyof typeof RECURRENCE_LABELS;

/** Variável vazia faz a Meta recusar o modelo: sem nome conhecido, vai este texto. */
export const TEMPLATE_NAME_FALLBACK = "cliente";

/** Sem nome conhecido, tira {nome} junto com a vírgula: "Olá, {nome}!" vira "Olá!". */
function removeNameVariable(text: string): string {
  return text
    .replace(/^[ \t]*\{nome\}[ \t]*[,!:]?[ \t]*/gm, "")
    .replace(/[ \t]*,?[ \t]*\{nome\}/g, "");
}

export function renderCustomReminderText(
  text: string,
  values: CustomReminderValues,
): string {
  const source = values.nome ? text : removeNameVariable(text);
  return source.replace(
    /\{(nome|data|hora)\}/g,
    (_match, key: CustomReminderVariableKey) => values[key] ?? "",
  );
}

const WEEKDAY_NAMES = [
  "domingo",
  "segunda",
  "terça",
  "quarta",
  "quinta",
  "sexta",
  "sábado",
];

/** "Toda segunda às 08:30", "Todo dia 5 às 09:00", "Em 22/12 às 14:00". */
export function describeCustomReminderSchedule(params: {
  recurrenceType: CustomReminderRecurrence;
  remindTime: string;
  dayOfMonth: number | null;
  nextRemindAt: Date | string | null;
}): string {
  const next = params.nextRemindAt ? new Date(params.nextRemindAt) : null;
  const brazilNext = next
    ? new Date(next.getTime() - 3 * 60 * 60 * 1000)
    : null;
  const time = `às ${params.remindTime}`;
  if (params.recurrenceType === "MONTHLY") {
    const day = params.dayOfMonth ?? brazilNext?.getUTCDate();
    return day ? `Todo dia ${day} ${time}` : `Todo mês ${time}`;
  }
  if (
    params.recurrenceType === "WEEKLY" ||
    params.recurrenceType === "BIWEEKLY"
  ) {
    const weekday = brazilNext ? WEEKDAY_NAMES[brazilNext.getUTCDay()] : null;
    const prefix =
      params.recurrenceType === "WEEKLY" ? "Toda" : "A cada 15 dias, na";
    return weekday
      ? `${prefix} ${weekday} ${time}`
      : `${RECURRENCE_LABELS[params.recurrenceType]} ${time}`;
  }
  if (!brazilNext) return `Uma vez ${time}`;
  const day = String(brazilNext.getUTCDate()).padStart(2, "0");
  const month = String(brazilNext.getUTCMonth() + 1).padStart(2, "0");
  return `Em ${day}/${month} ${time}`;
}
