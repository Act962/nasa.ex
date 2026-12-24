import dayjs from "dayjs";

// Estado do painel do dia, derivado dos horários do agendamento (spec 0192, D-1).

export type PresenceState = "WAITING" | "ARRIVED" | "IN_ROOM" | "IN_SERVICE" | "DONE";

export interface PresenceFields {
  status: string;
  arrivedAt?: Date | string | null;
  inRoomAt?: Date | string | null;
  inServiceAt?: Date | string | null;
}

export const PRESENCE_STATES: PresenceState[] = ["WAITING", "ARRIVED", "IN_ROOM", "IN_SERVICE", "DONE"];

/** O rótulo do passo "na sala" usa o nome que a empresa dá ao local ("Sala", "Consultório"). */
export function presenceLabel(state: PresenceState, roomLabel: string): string {
  const labels: Record<PresenceState, string> = {
    WAITING: "Aguardando chegada",
    ARRIVED: "Na recepção",
    IN_ROOM: roomLabel,
    IN_SERVICE: "Em atendimento",
    DONE: "Concluídos",
  };
  return labels[state];
}

/** `null` para cancelado e falta: não entram no painel. */
export function getPresenceState(appointment: PresenceFields): PresenceState | null {
  if (appointment.status === "CANCELLED" || appointment.status === "NO_SHOW") return null;
  if (appointment.status === "DONE") return "DONE";
  if (appointment.inServiceAt) return "IN_SERVICE";
  if (appointment.inRoomAt) return "IN_ROOM";
  if (appointment.arrivedAt) return "ARRIVED";
  return "WAITING";
}

/** "Chegou 14:16 · espera 12 min", "Sala 14:30", "Em atendimento 14:35". */
export function describePresence(appointment: PresenceFields, roomLabel: string, now: Date = new Date()): string | null {
  const state = getPresenceState(appointment);
  const time = (value: Date | string | null | undefined) => (value ? dayjs(value).format("HH:mm") : "");
  if (state === "IN_SERVICE") return `Em atendimento ${time(appointment.inServiceAt)}`;
  if (state === "IN_ROOM") return `${roomLabel} ${time(appointment.inRoomAt)}`;
  if (state === "ARRIVED") {
    const waitingMinutes = Math.max(0, dayjs(now).diff(dayjs(appointment.arrivedAt), "minute"));
    return `Chegou ${time(appointment.arrivedAt)} · espera ${waitingMinutes} min`;
  }
  return null;
}
