import { orpc } from "@/lib/orpc";
import { pusherClient } from "@/lib/pusher";
import {
  useMutation,
  useQuery,
  useQueryClient,
  useInfiniteQuery,
} from "@tanstack/react-query";
import { useEffect, useMemo, useRef } from "react";
import { conversationProps, InfiniteConversations } from "../types";
import {
  buildConversationsListQueryKey,
  listHasNarrowingFilters,
  newMessageChangesSortKey,
  sortKeepsNewestOnTop,
  type ConversationListFilters,
} from "../lib/conversation-filters-state";
import { toast } from "sonner";
import {
  playSoundNotification,
  useSoundNotificationSettings,
  readSoundNotificationSettings,
} from "@/features/tracking-settings/hooks/use-sound-notification";
import { isMultiTrackingSelection } from "../lib/unified-chat";

export function useInfinityConversation(
  filters: ConversationListFilters,
  currentConversationId?: string,
) {
  const trackingId = filters.trackingId;
  const queryClient = useQueryClient();
  const reopenLead = useMutation(orpc.leads.update.mutationOptions({}));
  const { settings } = useSoundNotificationSettings(trackingId);

  // Só a ordenação default garante que "mensagem nova" = "vai pro topo".
  // Nas demais, mover a conversa mentiria sobre a ordem pedida — a gente
  // atualiza no lugar e deixa o refetch reposicionar (spec 0011, CB-10).
  const keepsNewestOnTop = sortKeepsNewestOnTop(
    filters.sortBy,
    filters.sortDirection,
  );
  // A inserção otimista de conversa nova só é segura numa lista sem
  // estreitamento e na ordenação default; fora disso o cliente não tem
  // como saber se a conversa pertence à lista, nem onde ela entra.
  const canInsertOptimistically =
    keepsNewestOnTop && !listHasNarrowingFilters(filters);
  // Mensagem nova em `lastMessageAt` muda a própria chave de ordenação:
  // manter a conversa no lugar deixaria a posição errada até algum outro
  // refetch, que pode nunca vir (staleTime 30s, sem refetch no foco).
  const needsServerReorder =
    !keepsNewestOnTop && newMessageChangesSortKey(filters.sortBy);
  const filtersSignature = JSON.stringify(
    buildConversationsListQueryKey(filters),
  );

  useEffect(() => {
    if (!trackingId) return;

    const queryKey = buildConversationsListQueryKey(filters);
    // Nas visões de vários funis vale a preferência de som do funil do evento (spec 0160).
    const isMultiTracking = isMultiTrackingSelection(trackingId);
    const settingsFor = (eventTrackingId: string | undefined) =>
      isMultiTracking && eventTrackingId ? readSoundNotificationSettings(eventTrackingId) : settings;
    const findCachedTrackingId = (conversationId: string): string | undefined => {
      const cached = queryClient.getQueryData<{ pages: { items: { id: string; trackingId?: string }[] }[] }>(queryKey);
      return cached?.pages.flatMap((page) => page.items).find((item) => item.id === conversationId)?.trackingId;
    };

    const conversationHandler = (body: conversationProps) => {
      playSoundNotification(settingsFor(body.trackingId));

      if (!canInsertOptimistically) {
        // Deixa o servidor decidir se a conversa entra na lista e em que
        // posição — o payload do Pusher não traz o lead, então filtrar
        // aqui é impossível.
        queryClient.invalidateQueries({ queryKey });
        return;
      }

      queryClient.setQueryData(queryKey, (old: any) => {
        if (!old) return old;

        const exists = old.pages.some((page: any) =>
          page.items.some((item: any) => item.id === body.id),
        );

        if (exists) return old;

        const updatedPages = [...old.pages];
        updatedPages[0] = {
          ...updatedPages[0],
          items: [body, ...updatedPages[0].items],
        };

        return {
          ...old,
          pages: updatedPages,
        };
      });
    };

    const messageHandler = (message: any) => {
      // Som por mensagem do lead — opt-in via "Reproduzir som sempre que
      // um lead enviar uma mensagem" nas configurações. Só toca pra
      // mensagens recebidas (não tocar quando NÓS enviamos).
      const messageSettings = settingsFor(
        isMultiTracking ? findCachedTrackingId(message.conversationId) : undefined,
      );
      if (messageSettings.playOnLeadMessage && !message.fromMe) {
        playSoundNotification(messageSettings);
      }

      let found = false;
      let reopenLeadId: string | null = null;
      queryClient.setQueryData(queryKey, (old: any) => {
        if (!old) return old;

        let conversationToMove: any = null;
        let originPageIndex = 0;
        let originItemIndex = 0;

        const newPages = old.pages.map((page: any, pageIndex: number) => {
          const newItems = page.items.filter((item: any, itemIndex: number) => {
            if (item.id === message.conversationId) {
              originPageIndex = pageIndex;
              originItemIndex = itemIndex;
              const shouldReopen = item?.lead?.statusFlow === "FINISHED";

              if (shouldReopen) {
                reopenLeadId = item.leadId ?? item?.lead?.id ?? null;
              }

              conversationToMove = {
                ...item,
                lastMessage: message,
                lastMessageAt: message.createdAt,
                lead: shouldReopen
                  ? {
                      ...item.lead,
                      statusFlow: "ACTIVE",
                    }
                  : item.lead,
                unreadCount:
                  message.conversationId === currentConversationId
                    ? 0
                    : !message.fromMe
                      ? (item.unreadCount || 0) + 1
                      : item.unreadCount,
              };
              found = true;
              return false;
            }
            return true;
          });
          return { ...page, items: newItems };
        });

        if (conversationToMove) {
          if (keepsNewestOnTop) {
            newPages[0].items = [conversationToMove, ...newPages[0].items];
          } else {
            // Devolve a conversa à posição em que estava; a ordem correta
            // vem do servidor no próximo refetch.
            newPages[originPageIndex].items.splice(
              originItemIndex,
              0,
              conversationToMove,
            );
          }
        }

        return {
          ...old,
          pages: newPages,
        };
      });

      if (!found || needsServerReorder) {
        queryClient.invalidateQueries({ queryKey });
      }

      // Se a conversa estava finalizada e o lead voltou a falar,
      // reabra o lead no backend para ele sair de "Finalizados".
      if (reopenLeadId) {
        reopenLead.mutate({ id: reopenLeadId, statusFlow: "ACTIVE" } as any);
        queryClient.invalidateQueries({ queryKey: ["conversations.list"] });
      }
    };

    const leadUpdatedHandler = () => {
      queryClient.invalidateQueries({ queryKey });
      queryClient.invalidateQueries({
        queryKey: orpc.conversation.get.key(),
      });
    };

    pusherClient.bind("conversation:new", conversationHandler);
    pusherClient.bind("message:new", messageHandler);
    pusherClient.bind("lead:updated", leadUpdatedHandler);

    return () => {
      pusherClient.unbind("conversation:new", conversationHandler);
      pusherClient.unbind("message:new", messageHandler);
      pusherClient.unbind("lead:updated", leadUpdatedHandler);
    };
  }, [
    trackingId,
    // Assinatura serializada dos filtros: o objeto `filters` é novo a cada
    // render, então depender dele re-registraria os handlers do Pusher sem
    // parar. A string só muda quando um filtro muda de verdade.
    filtersSignature,
    keepsNewestOnTop,
    canInsertOptimistically,
    needsServerReorder,
    queryClient,
    currentConversationId,
    reopenLead,
    // Necessário pra que o handler capture sempre o `playOnLeadMessage`
    // atual quando o usuário liga/desliga o toggle sem dar refresh.
    settings,
  ]);
}

/**
 * Hook utilitário de listagem de conversas com infinite scroll.
 * Segue exatamente o mesmo padrão do ConversationsList.
 * Usado exclusivamente no ForwardMessageDialog.
 */
export function useConversationListInfinite({
  trackingId,
  search = "",
  enabled = true,
}: {
  trackingId: string;
  search?: string;
  enabled?: boolean;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);

  const infiniteOptions = orpc.conversation.list.infiniteOptions({
    input: (
      pageParam: { cursorId: string; cursorValue: string } | undefined,
    ) => ({
      trackingId,
      search,
      cursorId: pageParam?.cursorId,
      cursorValue: pageParam?.cursorValue,
      limit: 30,
      statusId: null,
    }),
    queryKey: ["conversations.list.forward", trackingId, search],
    initialPageParam: undefined,
    getNextPageParam: (lastPage) =>
      lastPage.nextCursorId && lastPage.nextCursorValue
        ? {
            cursorId: lastPage.nextCursorId,
            cursorValue: lastPage.nextCursorValue,
          }
        : undefined,
  });

  const { data, fetchNextPage, hasNextPage, isFetchingNextPage, isLoading } =
    useInfiniteQuery({
      ...infiniteOptions,
      staleTime: 30_000,
      refetchOnWindowFocus: false,
      enabled: enabled && !!trackingId,
    });

  const items = useMemo(
    () => data?.pages.flatMap((p) => p.items) ?? [],
    [data],
  );

  const isNearBottom = (el: HTMLDivElement) =>
    el.scrollHeight - el.scrollTop - el.clientHeight <= 80;

  const handleScroll = () => {
    const el = scrollRef.current;
    if (!el || !hasNextPage || isFetchingNextPage) return;
    if (isNearBottom(el)) fetchNextPage();
  };

  return { items, isLoading, isFetchingNextPage, scrollRef, handleScroll };
}

export function useCreateConversation({ trackingId }: { trackingId: string }) {
  const queryClient = useQueryClient();

  return useMutation(
    orpc.conversation.create.mutationOptions({
      onSuccess: (data) => {
        toast.success(data.message);
        if (data.contactsInvalids && data.contactsInvalids.length > 0) {
          toast.error(
            `Os seguintes contatos não estão no whatsapp: ${data.contactsInvalids.join(
              ", ",
            )}`,
          );
        }
        queryClient.invalidateQueries({
          queryKey: ["conversations.list", trackingId],
        });
        queryClient.invalidateQueries({
          queryKey: orpc.leads.get.queryKey({
            input: {
              id:
                data.leadIds && data.leadIds?.length > 0 ? data.leadIds[0] : "",
            },
          }),
        });
      },
      onError: (error) => {
        toast.error("Erro ao criar conversa!");
        console.error(error);
      },
    }),
  );
}

export function useFindChat({
  trackingId,
  phone,
  name,
  isGroup,
  limit = 20,
  offset = 0,
  enabled = true,
}: {
  trackingId: string;
  phone: string;
  name: string;
  isGroup?: boolean;
  limit?: number;
  offset?: number;
  enabled?: boolean;
}) {
  return useQuery(
    orpc.conversation.findChat.queryOptions({
      input: { trackingId, phone, name, isGroup, limit, offset },
      enabled:
        enabled &&
        !!trackingId &&
        (phone.trim().length > 0 || name.trim().length > 0),
      staleTime: 15_000,
    }),
  );
}
