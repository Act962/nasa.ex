"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { orpc } from "@/lib/orpc";

// Orçamentos com custo e margem e destaque de O.S. no Forge (spec 0161).

function useInvalidateForge() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: orpc.forge.key() });
}

export const useForgeQuotes = (input: { page?: number; search?: string } = {}) =>
  useQuery(orpc.forge.quotes.list.queryOptions({ input: { page: input.page ?? 0, search: input.search } }));

export const useSendForgeQuoteToClient = () => {
  const invalidate = useInvalidateForge();
  return useMutation(orpc.forge.quotes.sendToClient.mutationOptions({ onSuccess: invalidate }));
};

export const useImportForgeProductsSheet = () => {
  const invalidate = useInvalidateForge();
  return useMutation(orpc.forge.products.importSheet.mutationOptions({ onSuccess: invalidate }));
};

export const useUpdateForgeQuoteSettings = () => {
  const invalidate = useInvalidateForge();
  return useMutation(orpc.forge.settings.updateQuote.mutationOptions({ onSuccess: invalidate }));
};

export const useMarkForgeQuoteSent = () => {
  const invalidate = useInvalidateForge();
  return useMutation(orpc.forge.proposals.update.mutationOptions({ onSuccess: invalidate }));
};

export const useNextForgeProposalNumber = (enabled: boolean) =>
  useQuery({ ...orpc.forge.proposals.nextNumber.queryOptions(), enabled });

export const useForgeProposal = (proposalId: string | null) =>
  useQuery({
    ...orpc.forge.proposals.get.queryOptions({ input: { id: proposalId ?? "" } }),
    enabled: !!proposalId,
  });

export const useApproveForgeQuote = () => {
  const invalidate = useInvalidateForge();
  return useMutation(orpc.forge.quotes.approve.mutationOptions({ onSuccess: invalidate }));
};

export const useSyncForgeServiceOrder = () => {
  const invalidate = useInvalidateForge();
  return useMutation(orpc.forge.quotes.syncServiceOrder.mutationOptions({ onSuccess: invalidate }));
};
