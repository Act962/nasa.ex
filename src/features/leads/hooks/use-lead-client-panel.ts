"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { orpc } from "@/lib/orpc";
import { notifyClientMessageOutcome } from "../lib/client-message-outcome";

// Painel do cliente na ficha do lead (spec 0193).

export const useLeadClientPanel = (leadId: string, workspaceId: string | null = null) => {
  const { data, isLoading } = useQuery({
    ...orpc.leads.clientPanel.get.queryOptions({ input: { leadId, workspaceId } }),
    // Trocar de jornada não pisca a tela; trocar de cliente recomeça.
    placeholderData: (previous) => (previous?.lead.id === leadId ? previous : undefined),
  });
  return { panel: data ?? null, isLoading };
};

const useInvalidatePanel = () => {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: orpc.leads.clientPanel.key() });
};

/** O card aberto por cima da ficha é editado pelas rotas do Workspace: ao fechar, o painel precisa reler. */
export const useRefreshLeadClientPanel = useInvalidatePanel;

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
      onSuccess: ({ clientMessage }) => {
        invalidate();
        notifyClientMessageOutcome(clientMessage);
      },
      onError: (error) => toast.error(error.message),
    }),
  );
};

export const useJourneyHome = () => {
  const { data, isLoading } = useQuery({ ...orpc.leads.clientPanel.home.queryOptions(), staleTime: 0 });
  return { home: data ?? null, isLoading };
};

export interface JourneyBoardQuery {
  search: string;
  stageId: string | null;
  from: string;
  to: string;
  tagIds: string[];
  userIds: string[];
  page: number;
}

export const useJourneyBoard = (workspaceId: string, query: JourneyBoardQuery) => {
  const { data, error, isLoading, isFetching } = useQuery({
    ...orpc.leads.clientPanel.board.queryOptions({
      input: {
        workspaceId,
        search: query.search,
        stageId: query.stageId,
        from: query.from ? new Date(`${query.from}T00:00`) : null,
        to: query.to ? new Date(`${query.to}T23:59:59`) : null,
        tagIds: query.tagIds,
        userIds: query.userIds,
        page: query.page,
      },
    }),
    placeholderData: (previous) => (previous?.id === workspaceId ? previous : undefined),
  });
  return { board: data ?? null, error, isLoading, isFetching };
};

export const useJourneyLeadSearch = (search: string) => {
  const term = search.trim();
  const { data, isFetching } = useQuery({
    ...orpc.leads.clientPanel.search.queryOptions({ input: { search: term } }),
    enabled: term.length > 0,
    placeholderData: (previous) => previous,
  });
  return { leads: term ? (data?.leads ?? []) : [], isFetching };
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

/** Etapas das jornadas da empresa, para o filtro de Contatos (RF-11). */
export const useJourneyStageOptions = () => {
  const { home } = useJourneyHome();
  const boards = home?.boards ?? [];
  return boards.flatMap((board) => board.stages.map((stage) => ({ id: stage.id, name: boards.length > 1 ? `${board.name} · ${stage.name}` : stage.name })));
};
