"use client";

/**
 * Usado em DESKTOP (lg+) na sidebar do /tracking-chat — círculos dos canais
 * + menu "Filtros rápidos" e botão de filtros, abaixo do search input. Em MOBILE, esses
 * filtros migraram pro dock em órbita (`chat-orbit-dock.tsx`) e a gaveta
 * `chat-mobile-filters-sheet.tsx` + dropdown "..." do header — o componente é
 * renderizado com `hidden lg:flex` no `conversations-list.tsx`.
 */

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import {
  ChevronDownIcon,
  EllipsisIcon,
  ListFilterIcon,
  ShoppingBasket,
} from "lucide-react";
import { useUnansweredCounts } from "../hooks/use-unanswered-counts";
import { isAllOrganizationsSelection, isMultiTrackingSelection, toSingleTrackingId } from "../lib/unified-chat";
import { InstagramAccountAvatar, InstagramAccountMenu } from "./instagram-account-menu";
import { GUIDE_ANCHORS } from "@/features/astro-guides/lib/anchors";
import {
  useGmailStatus,
  useLeadEmailThreads,
} from "../hooks/use-tracking-chat-email";
import { ConversationFiltersPanel } from "./conversation-filters-panel";
import { ConversationTagFilter } from "./conversation-tag-filter";
import { useConversationFilters } from "../hooks/use-conversation-filters";
import { DEFAULT_CONVERSATION_SORT_BY } from "../lib/conversation-filters-state";
import Link from "next/link";
import { useId, useState, type SVGProps } from "react";
import { AppNotConnectedDialog } from "@/components/app-not-connected-dialog";
import { useSocialAccounts } from "@/features/social-accounts/hooks/use-social-accounts";
import { integrations } from "@/data/integrations";
import { useMarketplace } from "@/features/integrations/context/marketplace-context";
import { AstroMark } from "@/features/astro/components/astro-mark";
import {
  CATALOG_CHANNEL_LABEL,
  type ChannelFilter,
} from "../utils/channel-filter";

// Marcar um filtro rápido não fecha o menu: dá para escolher vários de uma vez.
const keepMenuOpen = (event: Event) => event.preventDefault();

interface ConversationFiltersProps {
  trackingId: string | null;
  selectedChannel: ChannelFilter;
  onChannelChange: (channel: ChannelFilter) => void;
  archivedOnly: boolean;
  onArchivedOnlyChange: (value: boolean) => void;
  selectedTagIds: string[];
  onSelectedTagIdsChange: (tagIds: string[]) => void;
  /** Conta do Instagram escolhida no menu do ícone (spec 0179). */
  selectedInstagramAccountId?: string | null;
  onInstagramAccountChange?: (accountId: string | null) => void;
}

/** Canais com recebimento real no Tracking Chat. */
const INSTAGRAM_CHANNEL_SLUG = "instagram-dm";
const CHAT_CHANNEL_SLUGS = new Set(["whatsapp-business", INSTAGRAM_CHANNEL_SLUG]);

export function ConversationFilters({
  trackingId,
  selectedChannel,
  onChannelChange,
  archivedOnly,
  onArchivedOnlyChange,
  selectedTagIds,
  onSelectedTagIdsChange,
  selectedInstagramAccountId,
  onInstagramAccountChange,
}: ConversationFiltersProps) {
  const { statusFlows, toggleStatusFlow, activeCount, sortBy, setSortBy } =
    useConversationFilters();
  const isAwaitingReplyFirst = sortBy === "awaitingReply";
  const quickFilterCount = [
    statusFlows.includes("FINISHED"),
    statusFlows.includes("ACTIVE"),
    isAwaitingReplyFirst,
    archivedOnly,
    selectedTagIds.length > 0,
  ].filter(Boolean).length;

  return (
    <div className="space-y-3 rounded-2xl border border-border/60 bg-accent-foreground/5 p-3">
      <ConversationChannelCircles
        trackingId={trackingId}
        selectedChannel={selectedChannel}
        onChannelChange={onChannelChange}
        hasMoreChannelsLink={false}
        selectedInstagramAccountId={selectedInstagramAccountId}
        onInstagramAccountChange={onInstagramAccountChange}
      />

      <div className="flex items-center gap-1.5 pt-1">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant={quickFilterCount > 0 ? "default" : "outline"}
              size="sm"
              className="h-8 min-w-0 flex-1 justify-between rounded-full px-3 text-xs"
            >
              <span className="truncate">
                Filtros rápidos{quickFilterCount > 0 ? ` (${quickFilterCount})` : ""}
              </span>
              <ChevronDownIcon className="size-3.5 shrink-0" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-56">
            {/* Atalhos do MESMO estado do filtro "Status" do painel — marcar
                aqui reflete lá e vice-versa (spec 0011, RF-4). O menu fica
                aberto a cada toque para dar para marcar mais de um. */}
            <DropdownMenuCheckboxItem
              checked={statusFlows.includes("FINISHED")}
              onCheckedChange={() => toggleStatusFlow("FINISHED")}
              onSelect={keepMenuOpen}
            >
              Finalizados
            </DropdownMenuCheckboxItem>
            <DropdownMenuCheckboxItem
              checked={statusFlows.includes("ACTIVE")}
              onCheckedChange={() => toggleStatusFlow("ACTIVE")}
              onSelect={keepMenuOpen}
            >
              Em atendimento
            </DropdownMenuCheckboxItem>
            {/* Atalho da ordenação "Sem resposta primeiro" do painel Ordenar. */}
            <DropdownMenuCheckboxItem
              checked={isAwaitingReplyFirst}
              onCheckedChange={() =>
                setSortBy(isAwaitingReplyFirst ? DEFAULT_CONVERSATION_SORT_BY : "awaitingReply")
              }
              onSelect={keepMenuOpen}
            >
              Sem resposta
            </DropdownMenuCheckboxItem>
            {/* "Arquivados" é exclusivo: mostra SÓ leads arquivados. */}
            <DropdownMenuCheckboxItem
              checked={archivedOnly}
              onCheckedChange={() => onArchivedOnlyChange(!archivedOnly)}
              onSelect={keepMenuOpen}
            >
              Arquivados
            </DropdownMenuCheckboxItem>
            <DropdownMenuSeparator />
            <ConversationTagFilter
              variant="submenu"
              trackingId={toSingleTrackingId(trackingId)}
              selectedTagIds={selectedTagIds}
              onSelectedTagIdsChange={onSelectedTagIdsChange}
            />
          </DropdownMenuContent>
        </DropdownMenu>

        <ConversationFiltersPanel
          trackingId={toSingleTrackingId(trackingId)}
          selectedTagIds={selectedTagIds}
          onSelectedTagIdsChange={onSelectedTagIdsChange}
          trigger={
            <Button
              variant={activeCount > 0 ? "default" : "outline"}
              size="sm"
              className="relative h-8 w-10 shrink-0 rounded-full px-2"
              aria-label={
                activeCount > 0 ? `Filtros (${activeCount} ativos)` : "Filtros"
              }
              title="Filtros"
            >
              <ListFilterIcon className="size-3.5" />
              {activeCount > 0 && (
                <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-0.5 text-[9px] font-bold text-primary-foreground ring-2 ring-background">
                  {activeCount}
                </span>
              )}
            </Button>
          }
        />
      </div>
    </div>
  );
}

interface ConversationChannelCirclesProps {
  trackingId: string | null;
  selectedChannel: ChannelFilter;
  onChannelChange: (channel: ChannelFilter) => void;
  className?: string;
  /** "Todos os canais" (leva às integrações). A barra do desktop não mostra; a gaveta do celular mostra. */
  hasMoreChannelsLink?: boolean;
  /** Com mais de uma conta, o ícone do Instagram abre o menu de contas (spec 0179, RF-7). */
  selectedInstagramAccountId?: string | null;
  onInstagramAccountChange?: (accountId: string | null) => void;
}

/** Círculos dos canais com contador de "sem resposta": fileira no desktop, aba do dock no celular. */
export function ConversationChannelCircles({
  trackingId,
  selectedChannel,
  onChannelChange,
  className,
  hasMoreChannelsLink = true,
  selectedInstagramAccountId = null,
  onInstagramAccountChange,
}: ConversationChannelCirclesProps) {
  const { installedSlugs } = useMarketplace();
  // Só canais que o Tracking Chat recebe de verdade. O catálogo tem Telegram,
  // LinkedIn, Slack etc. marcados só no navegador, sem integração por trás, e
  // o Messenger está incompleto (sempre cai no primeiro tracking, sem mídia).
  const messengerIntegrations = integrations.filter(
    (integration) =>
      integration.category === "messengers" &&
      CHAT_CHANNEL_SLUGS.has(integration.slug) &&
      // O Instagram não depende da marcação do catálogo (guardada só no navegador):
      // quem diz se está conectado são as contas dos Satélites, logo abaixo.
      (integration.slug === INSTAGRAM_CHANNEL_SLUG ||
        integration.status === "installed" ||
        installedSlugs.has(integration.slug)),
  );

  // O Instagram chega pelo COMMENTS: sem conta conectada (ou com credencial
  // recusada), o ícone fica apagado e leva à conexão (spec 0029, RF-13).
  const { data: socialAccounts } = useSocialAccounts();
  const instagramAccounts = (socialAccounts?.accounts ?? []).filter((account) => account.provider === "INSTAGRAM");
  const isInstagramReady = instagramAccounts.some((account) => account.status === "ACTIVE");
  const instagramNeedsReconnect = instagramAccounts.length > 0 && !isInstagramReady;
  const isUnifiedOrganizationsView = isAllOrganizationsSelection(trackingId);
  // As contas são da empresa ativa: na visão de todas as empresas o ícone filtra só o canal (spec 0179, CB-4).
  const hasInstagramAccountMenu =
    Boolean(onInstagramAccountChange) && instagramAccounts.length > 1 && !isUnifiedOrganizationsView;
  const selectedInstagramAccount =
    selectedChannel === "INSTAGRAM"
      ? instagramAccounts.find((account) => account.id === selectedInstagramAccountId) ?? null
      : null;
  const [instagramDialogOpen, setInstagramDialogOpen] = useState(false);

  // Contadores de "sem resposta" por canal e o estado do Gmail da empresa.
  const unanswered = useUnansweredCounts(trackingId);
  const gmailStatus = useGmailStatus();
  // A caixa de e-mail é por funil: fora das visões de vários funis (spec 0160, D-7).
  const isUnifiedView = isMultiTrackingSelection(trackingId);
  const { unansweredLeadCount: unansweredEmailLeads } = useLeadEmailThreads(
    toSingleTrackingId(trackingId),
    gmailStatus.isConnected,
  );

  return (
    // Cinco colunas: WhatsApp, Instagram, ASTRO, E-mail e Catálogo cabem numa linha só.
    <div className={cn("grid grid-cols-5 justify-items-center gap-1.5", className)}>
      {messengerIntegrations.map((integration) => {
        const mapping = getChannelMappingFromSlug(integration.slug);
        const channelId = mapping?.id ?? "ALL";
        const isActive = selectedChannel === channelId;
        const isDisconnectedInstagram =
          channelId === "INSTAGRAM" && !isInstagramReady;

        const unansweredCount = unanswered.byChannel[channelId] ?? 0;
        const isInstagramMenu = channelId === "INSTAGRAM" && !isDisconnectedInstagram && hasInstagramAccountMenu;

        const channelButton = (
            <button
              type="button"
              data-guide={isInstagramMenu ? GUIDE_ANCHORS.chatInstagramAccountMenu.id : undefined}
              title={
                isDisconnectedInstagram
                  ? "Instagram não conectado — conectar pelo COMMENTS"
                  : isInstagramMenu
                    ? "Instagram — escolher a conta"
                    : integration.name
              }
              onClick={() => {
                if (isInstagramMenu) return;
                if (isDisconnectedInstagram) setInstagramDialogOpen(true);
                else onChannelChange(isActive ? "ALL" : channelId);
              }}
              className={cn(
                "flex size-11 items-center justify-center rounded-full border transition-colors overflow-hidden bg-background",
                isActive
                  ? "border-primary bg-primary/10 text-primary"
                  : "border-border/70 text-muted-foreground hover:bg-accent",
                isDisconnectedInstagram &&
                  "opacity-60 grayscale hover:opacity-90",
              )}
            >
              {mapping?.renderIcon ? (
                mapping.renderIcon()
              ) : (
                <span className="text-base">{integration.icon}</span>
              )}
            </button>
        );

        return (
          <span key={integration.slug} className="relative">
            {isInstagramMenu ? (
              <InstagramAccountMenu
                accounts={instagramAccounts}
                selectedAccountId={selectedInstagramAccountId}
                isChannelActive={isActive}
                unansweredByAccount={unanswered.byInstagramAccount}
                unansweredTotal={unansweredCount}
                onSelectAccount={(accountId) => {
                  onInstagramAccountChange?.(accountId);
                  onChannelChange("INSTAGRAM");
                }}
                onClearChannel={() => {
                  onInstagramAccountChange?.(null);
                  onChannelChange("ALL");
                }}
              >
                {channelButton}
              </InstagramAccountMenu>
            ) : (
              channelButton
            )}
            {selectedInstagramAccount && channelId === "INSTAGRAM" && (
              <InstagramAccountAvatar
                account={selectedInstagramAccount}
                className="pointer-events-none absolute -bottom-1 -right-1 size-5 text-[10px] ring-2 ring-background"
              />
            )}
            <UnansweredBadge
              count={unansweredCount}
              label={`${unansweredCount} lead(s) sem resposta no ${integration.name}`}
            />
          </span>
        );
      })}

      <span className="relative">
        <button
          type="button"
          title="ASTRO CHAT — visitantes do site atendidos pelo ASTRO"
          onClick={() =>
            onChannelChange(
              selectedChannel === "ASTRO_CHAT" ? "ALL" : "ASTRO_CHAT",
            )
          }
          className={cn(
            "flex size-11 items-center justify-center rounded-full border transition-colors bg-background",
            selectedChannel === "ASTRO_CHAT"
              ? "border-info bg-info/10"
              : "border-border/70 hover:bg-accent",
          )}
        >
          <AstroMark className="size-7" />
        </button>
        <UnansweredBadge
          count={unanswered.byChannel.ASTRO_CHAT ?? 0}
          label={`${unanswered.byChannel.ASTRO_CHAT ?? 0} visitante(s) sem resposta no ASTRO CHAT`}
        />
      </span>

      {!isUnifiedView && (
      <span className="relative">
        <button
          type="button"
          title={
            gmailStatus.isConnected
              ? `E-mail — ${gmailStatus.mailboxEmail ?? "Gmail da empresa"}`
              : "E-mail — Gmail da empresa não conectado"
          }
          onClick={() =>
            onChannelChange(selectedChannel === "EMAIL" ? "ALL" : "EMAIL")
          }
          className={cn(
            "flex size-11 items-center justify-center rounded-full border transition-colors bg-background",
            selectedChannel === "EMAIL"
              ? "border-primary bg-primary/10"
              : "border-border/70 hover:bg-accent",
            // Sem Gmail conectado o ícone fica apagado, como o Instagram.
            !gmailStatus.isConnected && "opacity-60 grayscale hover:opacity-90",
          )}
        >
          <GmailLogoIcon className="size-5" />
        </button>
        <UnansweredBadge
          count={gmailStatus.isConnected ? unansweredEmailLeads : 0}
          label={`${unansweredEmailLeads} lead(s) esperando resposta por e-mail`}
        />
      </span>
      )}

      <AppNotConnectedDialog
        open={instagramDialogOpen}
        onOpenChange={setInstagramDialogOpen}
        icon={<InstagramLogoIcon />}
        title={
          instagramNeedsReconnect
            ? "Reconecte seu Instagram"
            : "Conecte seu Instagram pelo COMMENTS"
        }
        description={
          instagramNeedsReconnect
            ? "A conta do Instagram perdeu a autorização. Reconecte pelo COMMENTS para voltar a receber as mensagens aqui."
            : "O Instagram entra no ÓRBITA pelo app COMMENTS. Conecte sua conta lá e as mensagens do direct passam a aparecer aqui."
        }
        actionLabel="Ir para o COMMENTS"
        actionHref="/comments?tab=integracoes"
      />

      <span className="relative">
        <button
          type="button"
          title={CATALOG_CHANNEL_LABEL}
          aria-label={CATALOG_CHANNEL_LABEL}
          onClick={() =>
            onChannelChange(selectedChannel === "CATALOG" ? "ALL" : "CATALOG")
          }
          className={cn(
            "flex size-11 items-center justify-center rounded-full border transition-colors bg-background",
            selectedChannel === "CATALOG"
              ? "border-primary bg-primary/10 text-primary"
              : "border-border/70 text-muted-foreground hover:bg-accent",
          )}
        >
          <ShoppingBasket className="size-5 text-success" />
        </button>
        <UnansweredBadge
          count={unanswered.byChannel.CATALOG ?? 0}
          label={`${unanswered.byChannel.CATALOG ?? 0} pedido(s) do Catálogo online sem resposta`}
        />
      </span>

      {hasMoreChannelsLink && (
        <Link href="/integrations?category=mensageiros">
          <button
            type="button"
            title="Todos os canais"
            className={cn(
              "flex size-11 items-center justify-center rounded-full border transition-colors",
              selectedChannel === "ALL"
                ? "border-primary bg-primary/10 text-primary"
                : "border-border/70 text-muted-foreground hover:bg-accent",
            )}
          >
            <MoreChannelsIcon className="size-5" />
          </button>
        </Link>
      )}
    </div>
  );
}

function getChannelMappingFromSlug(slug: string):
  | {
      id: ChannelFilter;
      renderIcon?: () => React.JSX.Element;
    }
  | undefined {
  if (slug === "whatsapp-business") {
    return {
      id: "WHATSAPP",
      renderIcon: () => (
        <WhatsappLogoIcon className="size-5 text-brand-whatsapp" />
      ),
    };
  }

  if (slug === "instagram-dm") {
    return {
      id: "INSTAGRAM",
      renderIcon: () => <InstagramLogoIcon className="size-5" isBrandColored />,
    };
  }

  if (slug === "tiktok") {
    return {
      id: "TIKTOK",
      renderIcon: () => <TikTokLogoIcon className="size-5" />,
    };
  }

  if (slug === "facebook-messenger") {
    return {
      id: "FACEBOOK",
      renderIcon: () => (
        <FacebookLogoIcon className="size-5 text-brand-messenger" />
      ),
    };
  }

  return undefined;
}

function WhatsappLogoIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" {...props}>
      <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z" />
    </svg>
  );
}

/** Logo do Instagram com o degradê da marca; apagado quando a conta não está conectada (o botão aplica `grayscale`). */
function InstagramLogoIcon({ isBrandColored = false, ...props }: SVGProps<SVGSVGElement> & { isBrandColored?: boolean }) {
  const gradientId = useId();
  return (
    <svg viewBox="0 0 24 24" fill={isBrandColored ? `url(#${gradientId})` : "currentColor"} aria-hidden="true" {...props}>
      {isBrandColored && (
        <defs>
          <linearGradient id={gradientId} x1="0%" y1="100%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#feda75" />
            <stop offset="30%" stopColor="#fa7e1e" />
            <stop offset="60%" stopColor="#d62976" />
            <stop offset="85%" stopColor="#962fbf" />
            <stop offset="100%" stopColor="#4f5bd5" />
          </linearGradient>
        </defs>
      )}
      <path d="M7.75 2h8.5A5.75 5.75 0 0 1 22 7.75v8.5A5.75 5.75 0 0 1 16.25 22h-8.5A5.75 5.75 0 0 1 2 16.25v-8.5A5.75 5.75 0 0 1 7.75 2m0 1.8A3.95 3.95 0 0 0 3.8 7.75v8.5a3.95 3.95 0 0 0 3.95 3.95h8.5a3.95 3.95 0 0 0 3.95-3.95v-8.5a3.95 3.95 0 0 0-3.95-3.95zm8.95 1.35a1.1 1.1 0 1 1 0 2.2 1.1 1.1 0 0 1 0-2.2M12 6.85A5.15 5.15 0 1 1 6.85 12 5.16 5.16 0 0 1 12 6.85m0 1.8A3.35 3.35 0 1 0 15.35 12 3.35 3.35 0 0 0 12 8.65" />
    </svg>
  );
}

function TikTokLogoIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" {...props}>
      <path d="M14.64 3c.2 1.72 1.18 3.3 2.68 4.17A6.4 6.4 0 0 0 21 8.1v2.83a9.06 9.06 0 0 1-4.48-1.19v5.48A5.22 5.22 0 0 1 11.3 20.4 5.22 5.22 0 0 1 6.1 15.2 5.22 5.22 0 0 1 11.3 10c.26 0 .51.02.76.06v2.88a2.67 2.67 0 0 0-.76-.11 2.37 2.37 0 0 0-2.37 2.37 2.37 2.37 0 0 0 3.98 1.72c.36-.33.56-.8.56-1.29V3z" />
    </svg>
  );
}

function FacebookLogoIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" {...props}>
      <path d="M13.5 22v-8.2h2.77l.42-3.2H13.5V8.56c0-.93.26-1.56 1.6-1.56h1.7V4.13c-.3-.04-1.32-.13-2.51-.13-2.48 0-4.19 1.52-4.19 4.3v2.3H7.3v3.2h2.8V22z" />
    </svg>
  );
}

function MoreChannelsIcon(props: SVGProps<SVGSVGElement>) {
  return <EllipsisIcon aria-hidden="true" {...props} />;
}

/** Contador vermelho no canto do ícone do canal — some quando é zero. */
function UnansweredBadge({ count, label }: { count: number; label: string }) {
  if (count <= 0) return null;
  return (
    <span
      aria-label={label}
      title={label}
      className="pointer-events-none absolute -right-1 -top-1 z-10 flex h-5 min-w-5 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-bold text-white ring-2 ring-background"
    >
      {count > 99 ? "99+" : count}
    </span>
  );
}

/** Logo do Gmail nas cores oficiais — o canal E-mail é o Gmail da empresa. */
function GmailLogoIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="52 42 88 66"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden
      {...props}
    >
      <path fill="#4285f4" d="M58 108h14V74L52 59v43c0 3.32 2.69 6 6 6" />
      <path fill="#34a853" d="M120 108h14c3.32 0 6-2.69 6-6V59l-20 15" />
      <path fill="#fbbc04" d="M120 48v26l20-15v-8c0-7.42-8.47-11.65-14.4-7.2" />
      <path fill="#ea4335" d="M72 74V48l24 18 24-18v26L96 92" />
      <path
        fill="#c5221f"
        d="M52 51v8l20 15V48l-5.6-4.2c-5.94-4.45-14.4-.22-14.4 7.2"
      />
    </svg>
  );
}
