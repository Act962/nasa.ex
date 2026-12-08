"use client";

import { orpc } from "@/lib/orpc";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

// Regras de "Quando a proposta muda" (spec 0175).

export function useForgeEventRules() {
  return useQuery(orpc.forge.eventRules.list.queryOptions({ input: {} }));
}

export function useSaveForgeEventRule() {
  const qc = useQueryClient();
  return useMutation({
    ...orpc.forge.eventRules.save.mutationOptions(),
    onSuccess: () => qc.invalidateQueries({ queryKey: orpc.forge.eventRules.list.key() }),
  });
}

export function useForgeNoticeNumbers() {
  return useQuery(orpc.forge.eventRules.getNumbers.queryOptions({ input: {} }));
}

export function useSaveForgeNoticeNumbers() {
  const qc = useQueryClient();
  return useMutation({
    ...orpc.forge.eventRules.saveNumbers.mutationOptions(),
    onSuccess: () => qc.invalidateQueries({ queryKey: orpc.forge.eventRules.getNumbers.key() }),
  });
}
