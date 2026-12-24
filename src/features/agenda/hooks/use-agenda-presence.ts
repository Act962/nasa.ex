import { orpc } from "@/lib/orpc";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useRealtimeChannel } from "@/lib/realtime/use-realtime-channel";
import { AGENDA_DAY_CHANGED_EVENT, agendaDayChannelName } from "../realtime/agenda-day-channel";

// Painel do dia e desfecho da consulta (spec 0192).

const useInvalidateAgenda = () => {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: orpc.agenda.key() });
};

export const useMarkPresence = () => {
  const invalidateAgenda = useInvalidateAgenda();
  return useMutation(
    orpc.agenda.appointments.markPresence.mutationOptions({
      onSuccess: () => invalidateAgenda(),
      onError: (error) => toast.error(error.message),
    }),
  );
};

export const useUndoPresence = () => {
  const invalidateAgenda = useInvalidateAgenda();
  return useMutation(
    orpc.agenda.appointments.undoPresence.mutationOptions({
      onSuccess: () => invalidateAgenda(),
      onError: (error) => toast.error(error.message),
    }),
  );
};

export const useSaveOutcome = () => {
  const invalidateAgenda = useInvalidateAgenda();
  return useMutation(
    orpc.agenda.appointments.saveOutcome.mutationOptions({
      onSuccess: () => {
        invalidateAgenda();
        toast.success("Desfecho salvo");
      },
      onError: (error) => toast.error(error.message),
    }),
  );
};

/** Atualiza a Agenda quando alguém da empresa muda um agendamento (RF-8). */
export const useAgendaDayRealtime = (organizationId: string | null | undefined) => {
  const invalidateAgenda = useInvalidateAgenda();
  useRealtimeChannel(organizationId ? agendaDayChannelName(organizationId) : null, {
    [AGENDA_DAY_CHANGED_EVENT]: () => invalidateAgenda(),
  });
};
