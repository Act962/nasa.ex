import { shiftWorkMinutes, type ScheduleShift } from "../lib/schedule";
import { formatDurationMinutes, formatMinutesAsClock } from "../lib/zoned-time";

// Texto de um dia da escala nas telas (specs 0196 e 0197): "08:00–17:48 · 8h48", "Folga" ou "Férias".

export function describeShift(shift: Pick<ScheduleShift, "kind" | "startMinute" | "endMinute" | "breakMinutes">): string {
  if (shift.kind === "VACATION") return "Férias";
  if (shift.kind === "OFF" || shift.startMinute == null || shift.endMinute == null) return "Folga";
  return `${formatMinutesAsClock(shift.startMinute)}–${formatMinutesAsClock(shift.endMinute)} · ${formatDurationMinutes(shiftWorkMinutes(shift))}`;
}

export const WEEKDAY_SHORT_LABELS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

export type ShiftTone = "opening" | "middle" | "closing" | "off" | "vacation" | "fixed";

const MIDDLE_START_MINUTE = 11 * 60;
const CLOSING_START_MINUTE = 13 * 60;
const NIGHT_END_MINUTE = 19 * 60;

export const SHIFT_TONE_LABELS: Record<Exclude<ShiftTone, "fixed">, string> = {
  opening: "Abertura",
  middle: "Intermediário",
  closing: "Fechamento",
  off: "Folga",
  vacation: "Férias",
};

export const SHIFT_TONE_CLASSES: Record<ShiftTone, string> = {
  opening: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
  middle: "bg-violet-500/15 text-violet-700 dark:text-violet-300",
  closing: "bg-orange-500/15 text-orange-700 dark:text-orange-300",
  off: "border border-dashed border-border text-muted-foreground",
  vacation: "bg-info/15 text-info",
  fixed: "bg-muted/40 text-muted-foreground",
};

/** O turno sai do horário de entrada: o gestor não cadastra nada a mais. */
export function shiftToneOf(shift: Pick<ScheduleShift, "kind" | "startMinute"> | undefined): ShiftTone {
  if (!shift) return "fixed";
  if (shift.kind === "VACATION") return "vacation";
  if (shift.kind === "OFF" || shift.startMinute == null) return "off";
  if (shift.startMinute < MIDDLE_START_MINUTE) return "opening";
  if (shift.startMinute < CLOSING_START_MINUTE) return "middle";
  return "closing";
}

/** Quem está na loja no começo do dia (entra antes das 13h) e no fim (sai às 19h ou depois). */
export function coversDayPart(shift: Pick<ScheduleShift, "kind" | "startMinute" | "endMinute"> | undefined, dayPart: "morning" | "night"): boolean {
  if (!shift || shift.kind !== "WORK" || shift.startMinute == null || shift.endMinute == null) return false;
  if (dayPart === "morning") return shift.startMinute < CLOSING_START_MINUTE;
  return shift.endMinute >= NIGHT_END_MINUTE || shift.endMinute <= shift.startMinute;
}

export function initialsOf(name: string): string {
  return name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase())
    .join("");
}

/** A partir deste tamanho a Escala resume o mês e agrupa a semana por cargo (RF-14). */
export const LARGE_TEAM_SIZE = 8;
export const NO_CARGO_LABEL = "Sem cargo";

export function cargoLabelOf(member: { cargo: string | null }): string {
  return member.cargo ?? NO_CARGO_LABEL;
}

export function groupByCargo<TMember extends { cargo: string | null; name: string }>(members: TMember[]): { cargo: string; members: TMember[] }[] {
  const groups = new Map<string, TMember[]>();
  for (const member of members) {
    const cargo = cargoLabelOf(member);
    groups.set(cargo, [...(groups.get(cargo) ?? []), member]);
  }
  return [...groups.entries()]
    .sort(([cargoA], [cargoB]) => (cargoA === NO_CARGO_LABEL ? 1 : cargoB === NO_CARGO_LABEL ? -1 : cargoA.localeCompare(cargoB, "pt-BR")))
    .map(([cargo, groupMembers]) => ({ cargo, members: groupMembers.sort((memberA, memberB) => memberA.name.localeCompare(memberB.name, "pt-BR")) }));
}

export function normalizeSearch(text: string): string {
  return text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
}

/** "09/03/2027" a partir de "2027-03-09". */
export function formatDateKeyShort(dateKey: string): string {
  const [year, month, day] = dateKey.split("-");
  return `${day}/${month}/${year}`;
}
