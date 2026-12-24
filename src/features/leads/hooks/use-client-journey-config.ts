"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { orpc } from "@/lib/orpc";

// Tela "Configurar acompanhamento" (spec 0193, RF-16 e RF-17).

export const useClientJourneyConfig = (workspaceId: string) => {
  const { data, error, isLoading } = useQuery({ ...orpc.leads.clientPanel.config.get.queryOptions({ input: { workspaceId } }), retry: false });
  return { config: data ?? null, error, isLoading };
};

export type ClientJourneyConfigData = NonNullable<ReturnType<typeof useClientJourneyConfig>["config"]>;
export type ClientJourneyBoard = ClientJourneyConfigData["board"];
export type ClientJourneyStage = ClientJourneyBoard["stages"][number];
export type ClientJourneyTemplateItem = ClientJourneyStage["items"][number];
export type ClientJourneyTracking = ClientJourneyConfigData["trackings"][number];

export const useNewJourneyOptions = (isEnabled: boolean) => {
  const { data } = useQuery({ ...orpc.leads.clientPanel.config.newOptions.queryOptions(), enabled: isEnabled });
  return { journeys: data?.journeys ?? [], otherWorkspaces: data?.otherWorkspaces ?? [] };
};

const useConfigMutationOptions = () => {
  const queryClient = useQueryClient();
  return {
    onSuccess: () => queryClient.invalidateQueries({ queryKey: orpc.leads.clientPanel.key() }),
    onError: (error: Error) => toast.error(error.message),
  };
};

export const useCreateJourneyBoard = () => useMutation(orpc.leads.clientPanel.config.createBoard.mutationOptions(useConfigMutationOptions()));
export const useSetJourneyBoardFlag = () => useMutation(orpc.leads.clientPanel.config.setBoardFlag.mutationOptions(useConfigMutationOptions()));
export const useUpdateJourneyBoard = () => useMutation(orpc.leads.clientPanel.config.updateBoard.mutationOptions(useConfigMutationOptions()));
export const useAddJourneyStage = () => useMutation(orpc.leads.clientPanel.config.addStage.mutationOptions(useConfigMutationOptions()));
export const useSaveJourneyStage = () => {
  const options = useConfigMutationOptions();
  return useMutation(
    orpc.leads.clientPanel.config.saveStage.mutationOptions({
      ...options,
      // Recusado porque a etapa mudou: relê para a próxima tentativa partir da lista atual.
      onError: (error) => {
        options.onError(error);
        return options.onSuccess();
      },
    }),
  );
};
export const useDeleteJourneyStage = () => useMutation(orpc.leads.clientPanel.config.deleteStage.mutationOptions(useConfigMutationOptions()));
export const useReorderJourneyStages = () => useMutation(orpc.leads.clientPanel.config.reorderStages.mutationOptions(useConfigMutationOptions()));
export const useUpdateClientPanelLabels = () => useMutation(orpc.leads.clientPanel.updateLabels.mutationOptions(useConfigMutationOptions()));
