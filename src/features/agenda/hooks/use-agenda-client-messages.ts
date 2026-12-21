import { orpc } from "@/lib/orpc";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

// Mensagens automáticas ao cliente da agenda (spec 0185).

const LIST_REFRESH_MS = 60_000;

export const useAgendaClientMessages = (agendaId: string) =>
  useQuery(orpc.agenda.clientMessages.get.queryOptions({ input: { agendaId } }));

export const useSaveAgendaClientMessage = () => {
  const queryClient = useQueryClient();
  return useMutation(
    orpc.agenda.clientMessages.save.mutationOptions({
      onSuccess: (_data, variables) => {
        queryClient.invalidateQueries(orpc.agenda.clientMessages.get.queryOptions({ input: { agendaId: variables.agendaId } }));
      },
    }),
  );
};

export const useAppointmentMessages = (
  input: { scope?: "today" | "upcoming" | "failed"; appointmentId?: string },
  options?: { enabled?: boolean },
) =>
  useQuery({
    ...orpc.agenda.appointmentMessages.list.queryOptions({ input }),
    enabled: options?.enabled ?? true,
    refetchInterval: LIST_REFRESH_MS,
  });

/** Painel "Mensagens": lista paginada (50 por vez) com "Carregar mais". */
export const useAppointmentMessagesPages = (scope: "today" | "upcoming" | "failed", options?: { enabled?: boolean }) =>
  useInfiniteQuery({
    ...orpc.agenda.appointmentMessages.list.infiniteOptions({
      input: (cursor: string | undefined) => ({ scope, cursor }),
      initialPageParam: undefined,
      getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    }),
    enabled: options?.enabled ?? true,
    refetchInterval: LIST_REFRESH_MS,
  });

export const useSendAppointmentMessageNow = () => {
  const queryClient = useQueryClient();
  return useMutation(
    orpc.agenda.appointmentMessages.sendNow.mutationOptions({
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: orpc.agenda.appointmentMessages.list.key() });
      },
    }),
  );
};
