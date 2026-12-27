"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { orpc } from "@/lib/orpc";

// Hooks dos riscos trabalhistas e das férias (spec 0197).

export const useLaborRisks = (monthKey: string, options: { enabled?: boolean } = {}) =>
  useQuery({ ...orpc.timeClock.laborRisks.queryOptions({ input: { monthKey } }), enabled: options.enabled ?? true });

export const useMarkVacation = () => {
  const queryClient = useQueryClient();
  return useMutation(
    orpc.timeClock.markVacation.mutationOptions({
      onSuccess: () => queryClient.invalidateQueries({ queryKey: orpc.timeClock.key() }),
    }),
  );
};
