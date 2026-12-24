import { realtimePublisher } from "@/lib/realtime";
import { AGENDA_DAY_CHANGED_EVENT, agendaDayChannelName } from "./agenda-day-channel";

/** Avisa as telas abertas da Agenda que um agendamento mudou (spec 0192, RF-8). Best-effort, fora de transação. */
export async function publishAgendaDayChange(organizationId: string, appointmentId: string) {
  await realtimePublisher
    .publish(agendaDayChannelName(organizationId), AGENDA_DAY_CHANGED_EVENT, { appointmentId, at: new Date().toISOString() })
    .catch((error: unknown) => console.warn("[agenda] tempo real falhou", error));
}
