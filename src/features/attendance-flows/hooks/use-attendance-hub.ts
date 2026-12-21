import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { orpc } from "@/lib/orpc";

// Central do atendimento (spec 0186).

const HUB_REFRESH_MS = 60_000;

export const useAttendanceHubOverview = ({ enabled = true }: { enabled?: boolean } = {}) =>
  useQuery({ ...orpc.attendanceFlow.hubOverview.queryOptions(), refetchInterval: HUB_REFRESH_MS, enabled });

export const useLeadFollowUps = (scope: "upcoming" | "failed") =>
  useQuery(orpc.attendanceFlow.followUps.queryOptions({ input: { scope } }));

export type SendScheduleScope = "today" | "next7" | "sent" | "failed";

export const useSendSchedule = (scope: SendScheduleScope) =>
  useQuery({ ...orpc.attendanceFlow.sendSchedule.queryOptions({ input: { scope } }), refetchInterval: HUB_REFRESH_MS });

export const useAgendaMessageSettings = () => useQuery(orpc.attendanceFlow.agendaMessageSettings.queryOptions());

/** "Enviar agora" de uma mensagem da agenda vista na agenda de envios: atualiza as duas listas. */
export const useSendScheduledAgendaMessageNow = () => {
  const queryClient = useQueryClient();
  return useMutation(
    orpc.agenda.appointmentMessages.sendNow.mutationOptions({
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: orpc.attendanceFlow.sendSchedule.key() });
        queryClient.invalidateQueries({ queryKey: orpc.agenda.appointmentMessages.list.key() });
      },
    }),
  );
};
