"use client";

import { authClient } from "@/lib/auth-client";
import { LeadBox } from "./lead-box";
import { WhatsAppChannelChooser } from "./whatsapp-channel-chooser";
import { useInstagramAccounts } from "../hooks/use-instagram-accounts";
import { formatSocialChannelLabel } from "../lib/social-channel-badge";
import { ChatOrbitDock } from "./chat-orbit-dock";
import { cn } from "@/lib/utils";
import AddLeadSheet from "@/features/trackings/components/modal/add-lead-sheet";
import { ChatMobileFiltersSheet } from "./chat-mobile-filters-sheet";
import { ChatChannelsSheet } from "./chat-channels-sheet";
import { ConversationFilters } from "./conversation-filters";
import { useConversationFilters } from "../hooks/use-conversation-filters";
import { toConversationFiltersScopeKey } from "../lib/saved-conversation-filters";
import {
  buildConversationsListQueryKey,
  DEFAULT_CONVERSATION_SORT_BY,
  listHasNarrowingFilters,
  type ConversationListFilters,
} from "../lib/conversation-filters-state";

/** Keyset da lista — par (id, valor da coluna ordenada). Spec 0011, RF-10. */
interface ConversationListCursor {
  cursorId: string;
  cursorValue: string;
}
import { ImportFromWhatsAppButton } from "./import-from-whatsapp-button";
import { useHasUazapiOnlyActions } from "@/features/tracking-settings/hooks/use-whatsapp-provider";
import {
  PhoneIcon,
  SettingsIcon,
  UserPlusIcon,
  UserRoundPlusIcon,
  MoreHorizontalIcon,
  CheckCircle2Icon,
  CircleDashedIcon,
  ClockIcon,
  ListFilterIcon,
  PlusIcon,
} from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { LeadEmailPanel } from "@/features/tracking-chat/components/email/lead-email-panel";
import { InChatLinkBar } from "@/features/tracking-chat/components/in-chat-link-bar";
import { LeadTriggersHeaderButton } from "@/features/workflows/components/quick-builder/lead-triggers-header-button";
import { useInfinityConversation } from "../hooks/use-conversation";
import { useTrackingChatRealtimeSync } from "../hooks/use-tracking-chat-realtime-sync";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { CreateChatDialog } from "./create-chat-dialog";
import { useEffect, useMemo, useRef, useState } from "react";
import { useQueryTracking } from "@/features/tracking-settings/hooks/use-tracking";
import { WhatsAppInstanceStatus } from "@/generated/prisma/enums";
import { pusherClient } from "@/lib/pusher";
import { playIncomingChatBeep } from "../lib/notification-sound";
import { orpc } from "@/lib/orpc";
import { useInfiniteQuery } from "@tanstack/react-query";
import { Spinner } from "@/components/ui/spinner";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { SearchConversations } from "./search-conversaitons";
import { useDebouncedValue } from "@/hooks/use-debounced";
import { Instance } from "../types";
import type { ChannelFilter } from "../utils/channel-filter";
import { TrackingScopeSelect } from "./tracking-scope-select";
import {
  useChatOrganizationFilterActions,
  useExcludedChatOrganizationIds,
} from "../hooks/use-chat-organization-filter";

import { useParams, useRouter, useSearchParams } from "next/navigation";
import { GUIDE_ANCHORS } from "@/features/astro-guides/lib/anchors";
import { useUnifiedChatScope } from "../hooks/use-unified-chat-scope";
import {
  isAllOrganizationsSelection,
  isMultiTrackingSelection,
  toChatListScope,
  toSingleTrackingId,
} from "../lib/unified-chat";

const LAST_TRACKING_STORAGE_KEY = "tracking-chat:last-tracking-id";

function readLastTrackingId(): string | null {
  try {
    return window.localStorage.getItem(LAST_TRACKING_STORAGE_KEY);
  } catch {
    return null;
  }
}

function saveLastTrackingId(trackingId: string): void {
  try {
    window.localStorage.setItem(LAST_TRACKING_STORAGE_KEY, trackingId);
  } catch {
    // Navegador sem armazenamento (aba anônima): só não lembra.
  }
}

const SEARCH_COLLAPSE_OFFSET_PX = 24;
const SEARCH_EXPAND_OFFSET_PX = 2;
// Grid 0fr ↔ 1fr anima a altura real do conteúdo, então recolher e reaparecer têm o mesmo ritmo.
const COLLAPSE_TRANSITION =
  "grid transition-[grid-template-rows,opacity,transform,margin] duration-[380ms] ease-[cubic-bezier(.4,0,.2,1)] motion-reduce:transition-none";

export function ConversationsList() {
  const { conversationId, trackingId } = useParams<{
    conversationId: string;
    trackingId?: string;
  }>();
  const searchParams = useSearchParams();
  const trackingIdFromQuery = searchParams.get("trackingId");
  const [open, setOpen] = useState(false);
  const [isMobileFiltersOpen, setIsMobileFiltersOpen] = useState(false);
  const [isChannelsSheetOpen, setIsChannelsSheetOpen] = useState(false);
  const [isAddLeadOpen, setIsAddLeadOpen] = useState(false);
  // No celular, a busca recolhe quando a lista desce e volta quando ela chega ao topo.
  const [isSearchCollapsed, setIsSearchCollapsed] = useState(false);
  const { trackings, isLoadingTrackings } = useQueryTracking();
  const { data: activeOrganization } = authClient.useActiveOrganization();
  const [selectedTracking, setSelectedTracking] = useState<string>(
    trackingId ?? trackingIdFromQuery ?? "",
  );
  const [search, setSearch] = useState("");
  // Filtros salvos da pessoa para o funil escolhido: trocar de funil traz os daquele funil (spec 0191).
  const filtersController = useConversationFilters(
    toConversationFiltersScopeKey(selectedTracking, activeOrganization?.id),
  );
  const { filters, isLoadingFilters, updateFilters, toggleStatusFlow, hasActiveFilters } = filtersController;
  const {
    statusId: selectedStatus,
    channel: selectedChannel,
    // Conta do Instagram escolhida no filtro (spec 0179, RF-7). Só vale com o canal Instagram selecionado.
    socialChannelId: selectedInstagramAccountId,
    tagIds: selectedTagIds,
    archivedOnly,
    responsibleEmail,
    temperatures,
    statusFlows,
    sortBy,
    sortDirection,
    favoritesOnly,
  } = filters;
  const setSelectedChannel = (channel: ChannelFilter) => updateFilters({ channel });
  const setSelectedInstagramAccountId = (socialChannelId: string | null) => updateFilters({ socialChannelId });
  // O canal E-mail não é uma conversa do chat: mostra o painel do Gmail (spec 0030).
  const isEmailChannel = selectedChannel === "EMAIL";
  const debouncedSearch = useDebouncedValue(search, 500);
  const router = useRouter();
  // Visões "Todas as empresas" e "Todos os funis" (spec 0160): o seletor guarda um valor especial no lugar do funil.
  const unifiedScope = useUnifiedChatScope();
  const isUnifiedView = isAllOrganizationsSelection(selectedTracking);
  const isMultiTrackingView = isMultiTrackingSelection(selectedTracking);
  // As contas são da empresa ativa: na visão de todas as empresas não há como filtrar por elas (spec 0179, CB-4).
  const instagramAccounts = useInstagramAccounts({ enabled: !isUnifiedView });
  const isInstagramAccountFilterActive =
    !isUnifiedView && selectedChannel === "INSTAGRAM" && instagramAccounts.hasManyAccounts;
  const activeInstagramAccountId = isInstagramAccountFilterActive ? selectedInstagramAccountId : null;

  const hasManyTrackings = trackings.length >= 2;
  const singleTrackingId = toSingleTrackingId(selectedTracking);
  // Empresas desmarcadas no seletor; só valem na visão "Todas as empresas" (RF-1c).
  const storedExcludedOrganizationIds = useExcludedChatOrganizationIds(
    unifiedScope.organizations.map((organization) => organization.id),
  );
  const excludedOrganizationIds = isUnifiedView ? storedExcludedOrganizationIds : [];
  const { showAllOrganizations } = useChatOrganizationFilterActions();

  // Uma única descrição dos filtros alimenta a query, a queryKey e o
  // handler de realtime — antes a key era montada à mão em dois lugares
  // e já tinha divergido (spec 0011).
  const listFilters: ConversationListFilters = {
    trackingId: selectedTracking,
    statusId: selectedStatus,
    search: debouncedSearch,
    statusFlows,
    channel: selectedChannel,
    socialChannelId: activeInstagramAccountId,
    tagIds: selectedTagIds,
    favoritesOnly,
    archivedOnly,
    responsibleEmail,
    temperatures,
    sortBy,
    sortDirection,
    excludedOrganizationIds,
  };
  const listQueryKey = buildConversationsListQueryKey(listFilters);

  // Filtros salvos, busca e empresas desmarcadas: qualquer um pode esvaziar a lista.
  const hasAnyFilterActive =
    hasActiveFilters ||
    listHasNarrowingFilters(listFilters) ||
    Boolean(debouncedSearch?.trim());

  const clearAllListFilters = () => {
    filtersController.clearAll();
    setSearch("");
    // Empresas desmarcadas também estreitam a lista: "Limpar filtros" volta todas.
    if (excludedOrganizationIds.length) showAllOrganizations();
  };

  const scrollRef = useRef<HTMLDivElement>(null);

  useInfinityConversation(listFilters, conversationId);

  const infinitiOptions = orpc.conversation.list.infiniteOptions({
    input: (pageParam: ConversationListCursor | undefined) => ({
      ...toChatListScope(selectedTracking, excludedOrganizationIds),
      statusId: selectedStatus,
      search: debouncedSearch,
      cursorId: pageParam?.cursorId,
      cursorValue: pageParam?.cursorValue,
      limit: 15,
      statusFlows,
      channel: selectedChannel === "ALL" || isEmailChannel ? null : selectedChannel,
      socialChannelId: activeInstagramAccountId,
      tagIds: selectedTagIds,
      favoritesOnly: favoritesOnly || undefined,
      archivedOnly: archivedOnly || undefined,
      responsibleEmail: responsibleEmail || undefined,
      temperatures,
      sortBy,
      sortDirection,
    }),
    queryKey: listQueryKey,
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
      ...infinitiOptions,
      staleTime: 30_000,
      refetchOnWindowFocus: false,
      enabled: !!selectedTracking && !isLoadingFilters && !isEmailChannel,
    });

  const items = useMemo(() => {
    return data?.pages.flatMap((p) => p.items) ?? [];
  }, [data]);

  // Lead da conversa aberta: "Gatilhos do lead" do topo já vem com ele.
  const openLead = items.find((item) => item.id === conversationId)?.lead;

  // Pin-to-top da conversa aberta — OPT-IN via `?pin=1` na URL. Antes era
  // automático (toda conversa selecionada subia), mas isso bagunçava o
  // contexto do operador quando ele clicava em conversas DENTRO de
  // /tracking-chat só pra dar uma olhada. Agora a UX é:
  //  - Operador chega aqui via o ícone do canal no card do kanban
  //    (`/tracking/<id>` → ícone WhatsApp/etc) com `?pin=1` → conversa
  //    sobe pro topo (faz sentido: ele tá iniciando atendimento desse lead)
  //  - Operador clica num LeadBox direto na lista → ordem natural mantida
  //    (não sobe), porque ele só tá navegando pra ver mensagens
  const pinSelected = searchParams.get("pin") === "1";
  const orderedItems = useMemo(() => {
    if (!conversationId || !pinSelected) return items;
    const idx = items.findIndex((it) => it.id === conversationId);
    if (idx <= 0) return items;
    const pinned = items[idx]!;
    return [pinned, ...items.slice(0, idx), ...items.slice(idx + 1)];
  }, [items, conversationId, pinSelected]);

  const isNearBottom = (el: HTMLDivElement) =>
    el.scrollHeight - el.scrollTop - el.clientHeight <= 80;

  const handleScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    // Folga entre recolher e reabrir: a mudança de altura mexe no scroll e, sem ela, o cabeçalho piscaria.
    setIsSearchCollapsed((wasCollapsed) =>
      wasCollapsed ? el.scrollTop > SEARCH_EXPAND_OFFSET_PX : el.scrollTop > SEARCH_COLLAPSE_OFFSET_PX,
    );
    if (!hasNextPage || isFetchingNextPage) return;

    if (isNearBottom(el)) {
      fetchNextPage();
    }
  };

  const currentTracking = trackings.find((t) => t.id === selectedTracking);
  // Lead aberto: na visão unificada o funil dele vem da própria conversa.
  const openLeadTrackingId = singleTrackingId ?? openLead?.trackingId ?? "";
  const whatsappInstance = currentTracking?.whatsappInstance;
  const noInstance = !whatsappInstance;
  const instanceDisconnected =
    whatsappInstance?.status === WhatsAppInstanceStatus.DISCONNECTED;
  const hasUazapiOnlyActions = useHasUazapiOnlyActions(currentTracking?.id);

  useEffect(() => {
    if (isLoadingTrackings || trackings.length === 0 || selectedTracking) return;
    const fromQuery =
      trackingIdFromQuery && trackings.find((t) => t.id === trackingIdFromQuery);
    // Sem tracking no endereço (menu "Chat"), volta ao último usado — se ainda
    // estiver na lista da org atual.
    const lastUsedId = readLastTrackingId();
    const lastUsed = lastUsedId ? trackings.find((t) => t.id === lastUsedId) : undefined;
    // Visão de vários funis no endereço ou como último uso: a validação vem depois.
    const multiTrackingId = trackingIdFromQuery || lastUsedId;
    const wantsMultiTrackingView = isMultiTrackingSelection(multiTrackingId);
    const id = wantsMultiTrackingView && multiTrackingId
      ? multiTrackingId
      : fromQuery
        ? fromQuery.id
        : (lastUsed?.id ?? trackings[0].id);
    setSelectedTracking(id);
    if (!trackingIdFromQuery) {
      const params = new URLSearchParams(searchParams.toString());
      params.set("trackingId", id);
      router.replace(`?${params.toString()}`, { scroll: false });
    }
  }, [
    trackings,
    isLoadingTrackings,
    selectedTracking,
    trackingIdFromQuery,
    searchParams,
    router,
  ]);

  // Troca de empresa: o funil e a busca da empresa anterior não valem mais (só reage à troca, não à 1ª carga).
  const previousOrganizationId = useRef(activeOrganization?.id);
  useEffect(() => {
    const organizationId = activeOrganization?.id;
    if (!organizationId) return;
    const previousId = previousOrganizationId.current;
    previousOrganizationId.current = organizationId;
    if (!previousId || previousId === organizationId) return;
    // A visão unificada não depende da empresa ativa (spec 0160, CB-6).
    if (isUnifiedView) return;
    setSelectedTracking("");
    setSearch("");
  }, [activeOrganization?.id, isUnifiedView]);

  // Funil do endereço/último usado pode ser de outra empresa (troca de empresa):
  // só vale se estiver na lista da empresa ativa.
  const isSelectedTrackingInOrg = trackings.some((tracking) => tracking.id === selectedTracking);
  // Visão unificada só vale para quem acompanha 2+ empresas; enquanto o escopo carrega, espera.
  const isSelectionValid = isUnifiedView
    ? unifiedScope.isLoading || unifiedScope.isAvailable
    : isMultiTrackingView
      ? hasManyTrackings
      : isSelectedTrackingInOrg;
  useEffect(() => {
    if (isLoadingTrackings || !selectedTracking || isSelectionValid) return;
    const fallbackId = trackings[0]?.id ?? "";
    setSelectedTracking(fallbackId);
    const params = new URLSearchParams(searchParams.toString());
    if (fallbackId) params.set("trackingId", fallbackId);
    else params.delete("trackingId");
    router.replace(`?${params.toString()}`, { scroll: false });
  }, [isLoadingTrackings, selectedTracking, isSelectionValid, trackings, searchParams, router]);

  useEffect(() => {
    if (!selectedTracking || !isSelectionValid) return;
    if (isUnifiedView && unifiedScope.isLoading) return;
    saveLastTrackingId(selectedTracking);
  }, [selectedTracking, isSelectionValid, isUnifiedView, unifiedScope.isLoading]);

  // Canais de tempo real: o funil escolhido ou todos os funis da visão unificada (spec 0160, D-4).
  // Os handlers globais de `useInfinityConversation` recebem os eventos de todos eles.
  const realtimeTrackingIds = isUnifiedView
    ? unifiedScope.trackings
        .filter((tracking) => !excludedOrganizationIds.includes(tracking.organization.id))
        .map((tracking) => tracking.id)
    : isMultiTrackingView
      ? unifiedScope.trackings
          .filter((tracking) => tracking.organization.id === activeOrganization?.id)
          .map((tracking) => tracking.id)
      : singleTrackingId
      ? [singleTrackingId]
      : [];
  const realtimeTrackingKey = realtimeTrackingIds.join(",");
  // Tags da lista em tempo real (automação ou botão Uazapi), em todos os funis da visão.
  useTrackingChatRealtimeSync({ trackingIds: realtimeTrackingIds });

  useEffect(() => {
    if (!realtimeTrackingKey) return;
    const subscribedTrackingIds = realtimeTrackingKey.split(",");

    // Notificação sonora pra mensagens inbound que chegam via in-chat
    // (widget público da page NASA Pages). Funciona mesmo se o atendente
    // não tiver a conversa aberta — fica monitorando o channel do
    // tracking inteiro. O cooldown interno de 1.5s no
    // `playIncomingChatBeep` evita duplicação se o Body também tocar
    // pra mesma mensagem.
    const handler = (body: { fromMe?: boolean; viaInChat?: boolean }) => {
      if (body?.fromMe === false && body?.viaInChat === true) {
        playIncomingChatBeep();
      }
    };
    const channels = subscribedTrackingIds.map((trackingId) => pusherClient.subscribe(trackingId));
    channels.forEach((channel) => channel.bind("message:new", handler));

    return () => {
      channels.forEach((channel) => channel.unbind("message:new", handler));
      subscribedTrackingIds.forEach((trackingId) => pusherClient.unsubscribe(trackingId));
    };
  }, [realtimeTrackingKey]);

  const instance: Instance | undefined = whatsappInstance
    ? {
        id: whatsappInstance.id,
        status: whatsappInstance.status,
        isBusiness: whatsappInstance.isBusiness,
        phoneNumber: whatsappInstance.phoneNumber,
      }
    : undefined;

  const pageSettings = selectedTracking
    ? `/tracking/${selectedTracking}/settings`
    : "/tracking/";

  const handleTrackingChange = (id: string) => {
    if (id === selectedTracking) return;
    setSelectedTracking(id);

    const params = new URLSearchParams(searchParams.toString());
    params.set("trackingId", id);
    router.replace(`?${params.toString()}`, { scroll: false });
  };

  return (
    <>
      {/* Funil que já tem conversas (ex.: pedidos do catálogo) não está na "primeira entrada"; lista vazia por filtro também não. */}
      {!isMultiTrackingView && !isLoadingTrackings && !isLoadingFilters && !isLoading && items.length === 0 && !hasAnyFilterActive && (isSelectedTrackingInOrg || trackings.length === 0) && (
        <WhatsAppChannelChooser trackingId={isSelectedTrackingInOrg ? selectedTracking : null} />
      )}
      <aside className="lg:flex w-full px-5 flex flex-col h-full overflow-hidden">
        {/* ── Header DESKTOP (lg+): mantém UX original "Tracking Chat" ── */}
        <div className="hidden lg:flex justify-between gap-2 mb-4 pt-4 shrink-0">
          <div className="flex min-w-0 items-center gap-2">
            <SidebarTrigger className="shrink-0" />
            <div className="min-w-0 text-lg leading-tight font-medium">Chat</div>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <LeadTriggersHeaderButton trackingId={openLeadTrackingId} leadId={openLead?.id} leadName={openLead?.name} />
            {!noInstance && !instanceDisconnected && !isLoadingTrackings && (
              <Button variant="ghost" size="sm" onClick={() => setOpen(true)}>
                <UserRoundPlusIcon className="size-4" />
              </Button>
            )}
            {!isMultiTrackingView && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => router.push(pageSettings)}
                data-guide={GUIDE_ANCHORS.chatSettingsButton.id}
              >
                <SettingsIcon className="size-4" />
              </Button>
            )}
          </div>
        </div>

        {/* ── Header MOBILE: WhatsApp-style ───────────────────────────
            - Esquerda: SidebarTrigger + menu "..." (filtros status flow)
            - Direita: phone (em breve) + "+" (novo lead)
            - Título grande "Conversas" em linha separada abaixo. */}
        <div className="lg:hidden flex justify-between items-center pt-4 mb-2 shrink-0">
          <div className="flex items-center gap-1">
            <SidebarTrigger className="shrink-0" />
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  className="rounded-full"
                  aria-label="Mais filtros"
                >
                  <MoreHorizontalIcon className="size-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="w-56">
                <DropdownMenuLabel>Filtros de status</DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuCheckboxItem
                  checked={statusFlows.includes("ACTIVE")}
                  onCheckedChange={() => toggleStatusFlow("ACTIVE")}
                >
                  <CircleDashedIcon className="size-3.5" /> Em atendimento
                </DropdownMenuCheckboxItem>
                <DropdownMenuCheckboxItem
                  checked={statusFlows.includes("FINISHED")}
                  onCheckedChange={() => toggleStatusFlow("FINISHED")}
                >
                  <CheckCircle2Icon className="size-3.5" /> Finalizados
                </DropdownMenuCheckboxItem>
                <DropdownMenuCheckboxItem
                  checked={sortBy === "awaitingReply"}
                  onCheckedChange={(checked) =>
                    updateFilters({ sortBy: checked ? "awaitingReply" : DEFAULT_CONVERSATION_SORT_BY })
                  }
                >
                  <ClockIcon className="size-3.5" /> Sem resposta
                </DropdownMenuCheckboxItem>
                <DropdownMenuSeparator />
                <DropdownMenuCheckboxItem
                  checked={archivedOnly}
                  onCheckedChange={(checked) => updateFilters({ archivedOnly: !!checked })}
                >
                  Arquivados
                </DropdownMenuCheckboxItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
          <div className="flex items-center gap-1">
            <LeadTriggersHeaderButton trackingId={openLeadTrackingId} leadId={openLead?.id} leadName={openLead?.name} compact />
            <Button
              variant="ghost"
              size="icon-sm"
              className="rounded-full"
              onClick={() =>
                toast.info("Em breve — ligações dentro do ÓRBITA Chat", {
                  position: "bottom-right",
                })
              }
              aria-label="Ligar (em breve)"
            >
              <PhoneIcon className="size-4" />
            </Button>
            <Button
              size="icon"
              className="size-10 rounded-full bg-foreground text-background shadow-lg hover:bg-foreground/90"
              onClick={() => setIsAddLeadOpen(true)}
              aria-label="Novo lead"
              data-guide={GUIDE_ANCHORS.chatNewLeadButton.id}
            >
              <PlusIcon className="size-5" />
            </Button>
          </div>
        </div>
        <div
          className={cn(
            "lg:hidden shrink-0",
            COLLAPSE_TRANSITION,
            isSearchCollapsed ? "mb-0 grid-rows-[0fr] -translate-y-2 opacity-0" : "mb-3 grid-rows-[1fr] opacity-100",
          )}
        >
          <h1 className="min-h-0 overflow-hidden text-2xl font-bold tracking-tight">Conversas</h1>
        </div>

        <div className="flex-1 flex flex-col gap-2 min-h-0">
          <TrackingScopeSelect
            value={selectedTracking}
            onValueChange={handleTrackingChange}
            trackings={trackings}
            organizations={unifiedScope.organizations}
            excludedOrganizationIds={excludedOrganizationIds}
            isAllOrganizationsAvailable={unifiedScope.isAvailable}
            isAllTrackingsAvailable={hasManyTrackings}
            disabled={isLoadingTrackings || trackings.length === 0}
          />

          <div
            className={cn(
              "shrink-0 lg:grid-rows-[1fr] lg:translate-y-0 lg:opacity-100",
              COLLAPSE_TRANSITION,
              isSearchCollapsed ? "-mt-2 grid-rows-[0fr] -translate-y-2 opacity-0" : "grid-rows-[1fr] opacity-100",
            )}
            aria-hidden={isSearchCollapsed || undefined}
          >
            <div className="min-h-0 overflow-hidden">
              <SearchConversations
                search={search}
                onSearchChange={setSearch}
                trackingId={singleTrackingId}
                onTrackingChange={(id: string | null) =>
                  handleTrackingChange(id ?? "")
                }
                statusId={selectedStatus}
                onStatusChange={(statusId) => updateFilters({ statusId })}
              />
            </div>
          </div>
          {/* DESKTOP (lg+): mantém row de channel circles + filter pills.
              MOBILE (default): esses filtros vão pro dock em órbita
              (`<ChatOrbitDock>`) + dropdown "..." do header. */}
          <div className="hidden lg:block">
            <ConversationFilters
              controller={filtersController}
              trackingId={selectedTracking || null}
              selectedInstagramAccountId={activeInstagramAccountId}
              onInstagramAccountChange={setSelectedInstagramAccountId}
            />
          </div>

          {/* Os filtros voltam sozinhos: o aviso evita achar que faltam conversas. */}
          {hasActiveFilters && !isEmailChannel && (
            <div className="flex shrink-0 items-center justify-between gap-2 px-1 text-xs text-muted-foreground">
              <span className="flex min-w-0 items-center gap-1.5">
                <ListFilterIcon className="size-3.5 shrink-0" />
                <span className="truncate">Seus filtros estão salvos</span>
              </span>
              <Button variant="ghost" size="sm" className="h-7 shrink-0 px-2 text-xs" onClick={filtersController.clearAll}>
                Limpar tudo
              </Button>
            </div>
          )}

          {selectedChannel === "IN_CHAT" && (
            <InChatLinkBar trackingId={singleTrackingId} />
          )}
          {isEmailChannel ? (
            <LeadEmailPanel trackingId={singleTrackingId} />
          ) : isLoading || isLoadingTrackings || (isLoadingFilters && !!selectedTracking) ? (
            <div className="flex-1 flex flex-col gap-2 overflow-y-auto mt-2 min-h-0">
              {Array.from({ length: 10 }).map((_, index) => (
                <Skeleton key={index} className="h-16 mt-1" />
              ))}
            </div>
          ) : (
            <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
              {/* Lista vazia POR CAUSA de filtro é um estado diferente
                  de "não tem conversa nenhuma": oferecer "importar do
                  WhatsApp" aqui faria o atendente achar que perdeu a base
                  (spec 0011, CB-11). */}
              {items.length === 0 && hasAnyFilterActive && (
                <Empty>
                  <EmptyHeader>
                    <EmptyMedia variant="icon">
                      <ListFilterIcon />
                    </EmptyMedia>
                    <EmptyTitle>Nenhuma conversa com esses filtros</EmptyTitle>
                    <EmptyDescription>
                      As conversas continuam aqui — os filtros ativos é que
                      não deixaram nenhuma passar.
                    </EmptyDescription>
                  </EmptyHeader>
                  <EmptyContent>
                    <Button variant="outline" onClick={clearAllListFilters}>
                      Limpar filtros
                    </Button>
                  </EmptyContent>
                </Empty>
              )}
              {items.length === 0 && !hasAnyFilterActive && (
                <Empty>
                  <EmptyHeader>
                    <EmptyMedia variant="icon">
                      <UserPlusIcon />
                    </EmptyMedia>
                    <EmptyTitle>Sem conversas</EmptyTitle>
                    <EmptyDescription>
                      Nenhuma conversa encontrada. Você pode adicionar
                      manualmente ou importar do seu WhatsApp conectado.
                    </EmptyDescription>
                  </EmptyHeader>
                  <EmptyContent>
                    <div className="flex flex-col gap-2">
                      {!isMultiTrackingView && (
                        <Button variant="default" onClick={() => setOpen(true)}>
                          Adicionar conversa
                        </Button>
                      )}
                      {/* Importação direta da uazapi — só faz sentido se
                          a instância está conectada e não é API Oficial
                          (a Meta não oferece busca de conversas). */}
                      {selectedTracking &&
                        !noInstance &&
                        !instanceDisconnected &&
                        hasUazapiOnlyActions && (
                          <ImportFromWhatsAppButton
                            trackingId={selectedTracking}
                          />
                        )}
                    </div>
                  </EmptyContent>
                </Empty>
              )}
              <div
                ref={scrollRef}
                onScroll={handleScroll}
                data-guide={GUIDE_ANCHORS.chatConversationList.id}
                className="overflow-y-auto flex flex-col gap-2 flex-1 pb-4 scroll-cols-tracking min-h-0"
              >
                {orderedItems.map((item) => {
                  const originTracking = isMultiTrackingView ? unifiedScope.trackingById.get(item.trackingId) : undefined;
                  return (
                  <LeadBox
                    instance={instance}
                    key={item.id}
                    item={item}
                    origin={
                      originTracking && {
                        // Em "Todos os funis" a empresa é sempre a ativa: o selo mostra só o funil.
                        organization: isUnifiedView ? originTracking.organization : null,
                        trackingName: originTracking.name,
                      }
                    }
                    unreadCount={(item as any).unreadCount}
                    instagramAccountLabel={
                      instagramAccounts.hasManyAccounts && item.socialChannel
                        ? formatSocialChannelLabel(item.socialChannel)
                        : null
                    }
                    highlightAwaitingReply={sortBy === "awaitingReply"}
                    lastMessage={{
                      body: item.lastMessage?.body || null,
                      createdAt: item.lastMessage?.createdAt,
                      mimetype: (item.lastMessage as any)?.mimetype,
                      fileName: (item.lastMessage as any)?.fileName,
                      fromMe: item.lastMessage?.fromMe,
                    }}
                  />
                  );
                })}
                {isFetchingNextPage && (
                  <div className="flex justify-center py-4">
                    <Spinner className="size-4" />
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
        <ChatOrbitDock
          trackingId={selectedTracking || null}
          selectedChannel={selectedChannel}
          activeFiltersCount={filtersController.activeCount + selectedTagIds.length}
          onOpenFilters={() => setIsMobileFiltersOpen(true)}
          onOpenChannels={() => setIsChannelsSheetOpen(true)}
        />
      </aside>
      <ChatChannelsSheet
        open={isChannelsSheetOpen}
        onOpenChange={setIsChannelsSheetOpen}
        trackingId={selectedTracking || null}
        selectedChannel={selectedChannel}
        onChannelChange={setSelectedChannel}
        selectedInstagramAccountId={activeInstagramAccountId}
        onInstagramAccountChange={setSelectedInstagramAccountId}
      />
      <ChatMobileFiltersSheet
        open={isMobileFiltersOpen}
        onOpenChange={setIsMobileFiltersOpen}
        controller={filtersController}
        trackingId={singleTrackingId}
      />
      <AddLeadSheet
        key={singleTrackingId ?? "sem-tracking"}
        open={isAddLeadOpen}
        onOpenChange={setIsAddLeadOpen}
        defaultTrackingId={singleTrackingId ?? undefined}
      />
      <CreateChatDialog
        trackingId={singleTrackingId ?? ""}
        isOpen={open}
        onOpenChange={setOpen}
        onCreateContact={() => setIsAddLeadOpen(true)}
      />
    </>
  );
}

