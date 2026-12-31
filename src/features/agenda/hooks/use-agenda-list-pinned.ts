"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { orpc } from "@/lib/orpc";

// Colunas fixas da lista da Agenda (escolha da pessoa e padrão da empresa).
export const useAgendaListPinned = () => useQuery(orpc.agenda.listPinned.get.queryOptions({ input: {} }));

export const useSetMyAgendaListPinned = () => {
  const queryClient = useQueryClient();
  const queryKey = orpc.agenda.listPinned.get.queryKey({ input: {} });
  return useMutation(
    orpc.agenda.listPinned.setMine.mutationOptions({
      // A coluna gruda na hora; o servidor confirma depois.
      onMutate: ({ pinnedColumns }) => {
        queryClient.setQueryData(queryKey, (current) =>
          current
            ? { ...current, pinnedColumns: pinnedColumns ?? current.orgDefault, isCustom: pinnedColumns !== null }
            : current,
        );
      },
      onSettled: () => queryClient.invalidateQueries({ queryKey: orpc.agenda.listPinned.key() }),
      onError: (error) => toast.error(error.message),
    }),
  );
};

export const useSetOrgAgendaListPinned = () => {
  const queryClient = useQueryClient();
  return useMutation(
    orpc.agenda.listPinned.setOrgDefault.mutationOptions({
      onSuccess: () => queryClient.invalidateQueries({ queryKey: orpc.agenda.listPinned.key() }),
      onError: (error) => toast.error(error.message),
    }),
  );
};
