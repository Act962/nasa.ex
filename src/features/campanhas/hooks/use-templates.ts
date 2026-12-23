import { orpc } from "@/lib/orpc";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

/**
 * Hooks de templates de marketing (Campanhas — Fase 2). A listagem busca ao
 * vivo na Graph API (por WABA do número de origem); a criação invalida a lista.
 */

export const useTemplates = (
  trackingId: string | undefined,
  options?: { enabled?: boolean },
) => {
  return useQuery({
    ...orpc.campanhas.listTemplates.queryOptions({
      input: { trackingId: trackingId ?? "" },
    }),
    enabled: Boolean(trackingId) && (options?.enabled ?? true),
    staleTime: 15_000,
  });
};

export const useCreateTemplate = (trackingId: string | undefined) => {
  const queryClient = useQueryClient();
  return useMutation(
    orpc.campanhas.createTemplate.mutationOptions({
      onSuccess: () => {
        if (!trackingId) return;
        queryClient.invalidateQueries({
          queryKey: orpc.campanhas.listTemplates.key({ input: { trackingId } }),
        });
      },
    }),
  );
};

/** Modelo que já está na Meta, no formato do formulário (editar ou duplicar). */
export const useTemplateDraft = (
  target: { trackingId: string; templateId: string; templateName: string } | null,
) => {
  return useQuery({
    ...orpc.campanhas.getTemplate.queryOptions({
      input: target ?? { trackingId: "", templateId: "", templateName: "" },
    }),
    enabled: target !== null,
    // O formulário copia os dados ao abrir: recarregar sozinho não pode trocar o que a pessoa digitou.
    staleTime: 0,
    gcTime: 0,
    refetchOnWindowFocus: false,
    retry: false,
  });
};

export const useUpdateTemplate = () => {
  const queryClient = useQueryClient();
  return useMutation(
    orpc.campanhas.updateTemplate.mutationOptions({
      onSuccess: () =>
        queryClient.invalidateQueries({ queryKey: orpc.campanhas.listTemplates.key() }),
    }),
  );
};

export const useDeleteTemplate = () => {
  const queryClient = useQueryClient();
  return useMutation(
    orpc.campanhas.deleteTemplate.mutationOptions({
      onSuccess: () =>
        queryClient.invalidateQueries({ queryKey: orpc.campanhas.listTemplates.key() }),
    }),
  );
};

export const useUploadTemplateSample = () => {
  return useMutation(orpc.campanhas.uploadTemplateSample.mutationOptions());
};
