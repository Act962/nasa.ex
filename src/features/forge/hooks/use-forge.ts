"use client";

import { orpc } from "@/lib/orpc";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSpacePointCtx } from "@/features/space-point/components/space-point-provider";

// ─── Products ───────────────────────────────────────────────────────────────

/** `includeIds`: itens da proposta em edição, que entram na lista mesmo arquivados. */
export function useForgeProducts(search?: string, archived = false, includeIds: string[] = []) {
  return useQuery(orpc.forge.products.list.queryOptions({ input: { search, ...(archived ? { archived } : {}), ...(includeIds.length > 0 ? { includeIds } : {}) } }));
}

/** Em quantas e em quais propostas o produto está (spec 0212). */
export function useForgeProductUsage(productId: string | null) {
  return useQuery({ ...orpc.forge.products.usage.queryOptions({ input: { id: productId ?? "" } }), enabled: Boolean(productId) });
}

export function useArchiveForgeProduct() {
  const qc = useQueryClient();
  return useMutation({
    ...orpc.forge.products.archive.mutationOptions(),
    onSuccess: () => qc.invalidateQueries({ queryKey: orpc.forge.products.list.key() }),
  });
}

export function useRestoreForgeProduct() {
  const qc = useQueryClient();
  return useMutation({
    ...orpc.forge.products.restore.mutationOptions(),
    onSuccess: () => qc.invalidateQueries({ queryKey: orpc.forge.products.list.key() }),
  });
}

export function useCreateForgeProduct() {
  const qc = useQueryClient();
  return useMutation({
    ...orpc.forge.products.create.mutationOptions(),
    onSuccess: () =>
      qc.invalidateQueries(
        orpc.forge.products.list.queryOptions({ input: {} }),
      ),
  });
}

export function useUpdateForgeProduct() {
  const qc = useQueryClient();
  return useMutation({
    ...orpc.forge.products.update.mutationOptions(),
    onSuccess: () =>
      qc.invalidateQueries(
        orpc.forge.products.list.queryOptions({ input: {} }),
      ),
  });
}

export function useDeleteForgeProduct() {
  const qc = useQueryClient();
  return useMutation({
    ...orpc.forge.products.delete.mutationOptions(),
    onSuccess: () =>
      qc.invalidateQueries(
        orpc.forge.products.list.queryOptions({ input: {} }),
      ),
  });
}

// ─── Proposals ──────────────────────────────────────────────────────────────

export function useForgeProposals(
  filters?: {
    status?: string;
    responsibleId?: string;
    clientId?: string;
  },
  { enabled = true }: { enabled?: boolean } = {},
) {
  return useQuery({
    ...orpc.forge.proposals.list.queryOptions({ input: filters ?? {} }),
    enabled,
  });
}

export function useCreateForgeProposal() {
  const qc = useQueryClient();
  const { earn } = useSpacePointCtx();
  return useMutation({
    ...orpc.forge.proposals.create.mutationOptions(),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: orpc.forge.proposals.key() });
      qc.invalidateQueries({ queryKey: orpc.forge.quotes.key() });
      qc.invalidateQueries(
        orpc.forge.dashboard.get.queryOptions({ input: {} }),
      );
      earn("create_proposal", "Proposta gerada 📄");
    },
  });
}

export function useUpdateForgeProposal() {
  const qc = useQueryClient();
  return useMutation({
    ...orpc.forge.proposals.update.mutationOptions(),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: orpc.forge.proposals.key() });
      qc.invalidateQueries({ queryKey: orpc.forge.quotes.key() });
      qc.invalidateQueries(
        orpc.forge.dashboard.get.queryOptions({ input: {} }),
      );
    },
  });
}

export function useDeleteForgeProposal() {
  const qc = useQueryClient();
  return useMutation({
    ...orpc.forge.proposals.delete.mutationOptions(),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: orpc.forge.proposals.key() });
      qc.invalidateQueries({ queryKey: orpc.forge.quotes.key() });
      qc.invalidateQueries(
        orpc.forge.dashboard.get.queryOptions({ input: {} }),
      );
    },
  });
}

// ─── Contracts ──────────────────────────────────────────────────────────────

export function useForgeContracts(filters?: { status?: string }) {
  return useQuery(
    orpc.forge.contracts.list.queryOptions({ input: filters ?? {} }),
  );
}

export function useCreateForgeContract() {
  const qc = useQueryClient();
  const { earn } = useSpacePointCtx();
  return useMutation({
    ...orpc.forge.contracts.create.mutationOptions(),
    onSuccess: () => {
      qc.invalidateQueries(
        orpc.forge.contracts.list.queryOptions({ input: {} }),
      );
      earn("contract_signed", "Contrato gerado ✍️");
    },
  });
}

export function useUpdateForgeContract() {
  const qc = useQueryClient();
  return useMutation({
    ...orpc.forge.contracts.update.mutationOptions(),
    onSuccess: () =>
      qc.invalidateQueries(
        orpc.forge.contracts.list.queryOptions({ input: {} }),
      ),
  });
}

export function useDeleteForgeContract() {
  const qc = useQueryClient();
  return useMutation({
    ...orpc.forge.contracts.delete.mutationOptions(),
    onSuccess: () =>
      qc.invalidateQueries(
        orpc.forge.contracts.list.queryOptions({ input: {} }),
      ),
  });
}

// ─── Templates ──────────────────────────────────────────────────────────────

export function useForgeTemplates() {
  return useQuery(orpc.forge.templates.list.queryOptions({ input: {} }));
}

export function useCreateForgeTemplate() {
  const qc = useQueryClient();
  return useMutation({
    ...orpc.forge.templates.create.mutationOptions(),
    onSuccess: () =>
      qc.invalidateQueries(
        orpc.forge.templates.list.queryOptions({ input: {} }),
      ),
  });
}

export function useUpdateForgeTemplate() {
  const qc = useQueryClient();
  return useMutation({
    ...orpc.forge.templates.update.mutationOptions(),
    onSuccess: () =>
      qc.invalidateQueries(
        orpc.forge.templates.list.queryOptions({ input: {} }),
      ),
  });
}

export function useDeleteForgeTemplate() {
  const qc = useQueryClient();
  return useMutation({
    ...orpc.forge.templates.delete.mutationOptions(),
    onSuccess: () =>
      qc.invalidateQueries(
        orpc.forge.templates.list.queryOptions({ input: {} }),
      ),
  });
}

// ─── Settings ───────────────────────────────────────────────────────────────

export function useForgeSettings() {
  return useQuery(orpc.forge.settings.get.queryOptions({ input: {} }));
}

export function useUpdateForgeSettings() {
  const qc = useQueryClient();
  return useMutation({
    ...orpc.forge.settings.update.mutationOptions(),
    onSuccess: () =>
      qc.invalidateQueries(orpc.forge.settings.get.queryOptions({ input: {} })),
  });
}

export function useUpdateForgeProposalLook() {
  const qc = useQueryClient();
  return useMutation({
    ...orpc.forge.settings.updateProposalLook.mutationOptions(),
    onSuccess: () =>
      qc.invalidateQueries(orpc.forge.settings.get.queryOptions({ input: {} })),
  });
}

export function useUpdateForgeClosingSettings() {
  const qc = useQueryClient();
  return useMutation({
    ...orpc.forge.settings.updateClosing.mutationOptions(),
    onSuccess: () =>
      qc.invalidateQueries(orpc.forge.settings.get.queryOptions({ input: {} })),
  });
}

// ─── Dashboard ──────────────────────────────────────────────────────────────

export function useForgeDashboard() {
  return useQuery(orpc.forge.dashboard.get.queryOptions({ input: {} }));
}

export function useTrackProposalView() {
  return useMutation(orpc.forge.proposals.trackProposalView.mutationOptions());
}
