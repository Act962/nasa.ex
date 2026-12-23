"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { orpc } from "@/lib/orpc";

// Painel do cliente na ficha do lead (spec 0193).

export const useLeadClientPanel = (leadId: string) => {
  const { data, isLoading } = useQuery(orpc.leads.clientPanel.get.queryOptions({ input: { leadId } }));
  return { panel: data ?? null, isLoading };
};

const useInvalidatePanel = () => {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: orpc.leads.clientPanel.key() });
};

export const useStartClientJourney = () => {
  const invalidate = useInvalidatePanel();
  return useMutation(
    orpc.leads.clientPanel.start.mutationOptions({
      onSuccess: () => invalidate(),
      onError: (error) => toast.error(error.message),
    }),
  );
};

export const useMoveClientJourneyStage = () => {
  const invalidate = useInvalidatePanel();
  return useMutation(
    orpc.leads.clientPanel.moveStage.mutationOptions({
      onSuccess: () => invalidate(),
      onError: (error) => toast.error(error.message),
    }),
  );
};

export const useCommentOnClientJourney = () => {
  const invalidate = useInvalidatePanel();
  return useMutation(
    orpc.leads.clientPanel.comment.mutationOptions({
      onSuccess: () => invalidate(),
      onError: (error) => toast.error(error.message),
    }),
  );
};

/** Marcar item usa a mesma rota do Workspace: o card e o painel ficam iguais (CA-4). */
export const useToggleClientJourneyItem = () => {
  const invalidate = useInvalidatePanel();
  return useMutation(
    orpc.action.updateSubAction.mutationOptions({
      onSuccess: () => invalidate(),
      onError: (error) => toast.error(error.message),
    }),
  );
};

export const useClientJourneySettings = (trackingId: string | null, enabled = true) => {
  const { data, isLoading } = useQuery({
    ...orpc.leads.clientPanel.settings.queryOptions({ input: { trackingId: trackingId ?? "" } }),
    enabled: enabled && !!trackingId,
  });
  return { settings: data ?? null, isLoading };
};

const useSettingsMutation = () => {
  const queryClient = useQueryClient();
  return {
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: orpc.leads.clientPanel.key() });
      toast.success("Configuração salva");
    },
    onError: (error: Error) => toast.error(error.message),
  };
};

export const useSetJourneyBoard = () => useMutation(orpc.leads.clientPanel.setBoard.mutationOptions(useSettingsMutation()));
export const useSetJourneyStageChecklist = () => useMutation(orpc.leads.clientPanel.setStageChecklist.mutationOptions(useSettingsMutation()));
export const useUpdateClientPanelLabels = () => useMutation(orpc.leads.clientPanel.updateLabels.mutationOptions(useSettingsMutation()));

export const useClientJourneyList = (search: string) => {
  const { data, isLoading, isFetching } = useQuery({
    ...orpc.leads.clientPanel.list.queryOptions({ input: { search } }),
    placeholderData: (previous) => previous,
  });
  return { items: data?.items ?? [], hasBoard: data?.hasBoard ?? true, labels: data?.labels ?? null, isLoading, isFetching };
};

export const useUpdateClientJourneyItem = () => {
  const invalidate = useInvalidatePanel();
  return useMutation(
    orpc.leads.clientPanel.updateItem.mutationOptions({
      onSuccess: () => {
        invalidate();
        toast.success("Item atualizado");
      },
      onError: (error) => toast.error(error.message),
    }),
  );
};

export interface JourneyDashboardFilterState {
  from: string;
  to: string;
  tagIds: string[];
  userIds: string[];
}

export const useJourneyDashboard = (filters: JourneyDashboardFilterState) => {
  const { data, isLoading, isFetching } = useQuery({
    ...orpc.leads.clientPanel.dashboard.queryOptions({
      input: {
        from: filters.from ? new Date(`${filters.from}T00:00`) : null,
        to: filters.to ? new Date(`${filters.to}T23:59:59`) : null,
        tagIds: filters.tagIds,
        userIds: filters.userIds,
      },
    }),
    placeholderData: (previous) => previous,
  });
  return { dashboard: data ?? null, isLoading, isFetching };
};

export const useAttachClientJourneyFile = () => {
  const queryClient = useQueryClient();
  return useMutation(
    orpc.leads.clientPanel.attachFile.mutationOptions({
      onSuccess: () => queryClient.invalidateQueries({ queryKey: orpc.leads.clientPanel.key() }),
    }),
  );
};

export const usePublicClientJourney = (token: string) => {
  const { data, isLoading } = useQuery({ ...orpc.leads.clientPanel.publicJourney.queryOptions({ input: { token } }), retry: false });
  return { journey: data?.journey ?? null, isLoading };
};

/** Etapas dos quadros de jornada da empresa, para filtros (RF-11). Reaproveita a consulta da visão geral. */
export const useJourneyStageOptions = () => {
  const { dashboard } = useJourneyDashboard({ from: "", to: "", tagIds: [], userIds: [] });
  return (dashboard?.boards ?? []).flatMap((board) =>
    board.stages.map((stage) => ({ id: stage.id, name: dashboard && dashboard.boards.length > 1 ? `${board.name} · ${stage.name}` : stage.name })),
  );
};
