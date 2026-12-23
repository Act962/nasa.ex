"use client";

import { authClient } from "@/lib/auth-client";
import { orpc } from "@/lib/orpc";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  DEFAULT_SAVED_CONVERSATION_FILTERS,
  hasSavedFilters,
  isSortDefault,
  type SavedConversationFilters,
  type SavedConversationFiltersByScope,
} from "../lib/saved-conversation-filters";
import {
  DEFAULT_CONVERSATION_SORT_BY,
  DEFAULT_CONVERSATION_SORT_DIRECTION,
  type ConversationStatusFlow,
} from "../lib/conversation-filters-state";

const PANEL_DEFAULTS: Partial<SavedConversationFilters> = {
  responsibleEmail: null,
  temperatures: [],
  statusFlows: [],
  tagIds: [],
  favoritesOnly: false,
  sortBy: DEFAULT_CONVERSATION_SORT_BY,
  sortDirection: DEFAULT_CONVERSATION_SORT_DIRECTION,
};

/**
 * Filtros da lista de conversas, salvos por pessoa e por funil (spec 0191).
 *
 * O cache da query é a fonte única: a tela muda na hora e o salvamento vai por trás. Nada mora
 * na URL: abrir a conversa por uma notificação troca o endereço e apagava os filtros.
 */
export function useConversationFilters(scopeKey: string | null) {
  const queryClient = useQueryClient();
  const userId = authClient.useSession().data?.user.id;
  // Com a pessoa na chave: sair e entrar com outra conta não recarrega a página.
  const queryKey = [...orpc.userChatPreferences.getConversationFilters.queryKey(), userId];
  const { data: filtersByScope, isPending } = useQuery({
    ...orpc.userChatPreferences.getConversationFilters.queryOptions(),
    queryKey,
    enabled: !!userId,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });
  const saveFilters = useMutation(
    orpc.userChatPreferences.saveConversationFilters.mutationOptions({
      // Um salvamento por vez, na ordem dos cliques: vale sempre o último.
      scope: { id: "conversation-filters" },
      onError: () => toast.error("Não foi possível salvar seus filtros. Eles valem só até você sair do chat."),
    }),
  );

  const isLoadingFilters = isPending || !scopeKey;
  const filters: SavedConversationFilters =
    (scopeKey && filtersByScope?.[scopeKey]) || DEFAULT_SAVED_CONVERSATION_FILTERS;

  const updateFilters = (changes: Partial<SavedConversationFilters>) => {
    if (isLoadingFilters) return;
    // Lê do cache, não do render: dois ajustes no mesmo clique (canal e conta) se somam.
    const currentByScope = queryClient.getQueryData<SavedConversationFiltersByScope>(queryKey) ?? {};
    const nextFilters = {
      ...DEFAULT_SAVED_CONVERSATION_FILTERS,
      ...currentByScope[scopeKey],
      ...changes,
    };
    queryClient.setQueryData<SavedConversationFiltersByScope>(queryKey, {
      ...currentByScope,
      [scopeKey]: nextFilters,
    });
    saveFilters.mutate({
      scopeKey,
      // E-mail abre outra caixa, não filtra conversas: não volta aberto na próxima visita.
      filters: { ...nextFilters, channel: nextFilters.channel === "EMAIL" ? "ALL" : nextFilters.channel },
    });
  };

  /** Pills e painel "Status" compartilham este mesmo estado (spec 0011, RF-4). */
  const toggleStatusFlow = (value: ConversationStatusFlow) =>
    updateFilters({
      statusFlows: filters.statusFlows.includes(value)
        ? filters.statusFlows.filter((status) => status !== value)
        : [...filters.statusFlows, value],
    });

  const activeCount = [
    Boolean(filters.responsibleEmail),
    filters.temperatures.length > 0,
    filters.statusFlows.length > 0,
    filters.favoritesOnly,
    !isSortDefault(filters),
  ].filter(Boolean).length;

  return {
    filters,
    isLoadingFilters,
    updateFilters,
    toggleStatusFlow,
    /** Filtros do painel ativos, sem contar etiquetas. */
    activeCount,
    hasActiveFilters: hasSavedFilters(filters),
    clearPanelFilters: () => updateFilters(PANEL_DEFAULTS),
    clearAll: () => updateFilters(DEFAULT_SAVED_CONVERSATION_FILTERS),
  };
}

export type ConversationFiltersController = ReturnType<typeof useConversationFilters>;
