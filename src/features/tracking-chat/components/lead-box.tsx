"use client";

import type { Conversation, Lead } from "@/generated/prisma/client";
import { format, isToday, isYesterday } from "date-fns";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { MouseEvent, useCallback, useState } from "react";
import { AvatarLead } from "./avatar-lead";
import { ConversationChannelBadge } from "./conversation-channel-badge";
import { HeatRing } from "@/features/leads/components/lead-audit/heat-ring";
import { TriggerIcon } from "@/features/leads/components/lead-triggers/trigger-icon";
import { LEAD_SCREEN_PARAM } from "./lead-sidebar/sidebar-items";
import { computeLeadHeat } from "@/features/leads/components/lead-audit/lead-heat";
import type { LeadMetricsView } from "@/features/leads/components/lead-audit/metric-format";
import {
  ArrowUpRightIcon,
  Sparkles,
  MessageCircle,
  Clock,
  CheckCircle2,
  GitBranch,
  Star,
  UsersIcon,
  ListChecks,
} from "lucide-react";
import { clientPanelHref, journeyProgress } from "@/features/leads/lib/client-journey-include";
import { toast } from "sonner";

import { ListTags } from "./list-tags";
import { Badge } from "@/components/ui/badge";
import { getMessagePreview } from "./message-preview";
import { useMutationMarkReadMessage } from "../hooks/use-messages";
import { SelectTrackingPopover } from "@/features/leads/components/lead-info/select-tracking-field";
import { useMutationLeadUpdate } from "@/features/leads/hooks/use-lead-update";
import { cn } from "@/lib/utils";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import type { LucideIcon } from "lucide-react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { orpc } from "@/lib/orpc";

const STATUS_FLOW_CONFIG: Record<
  string,
  { label: string; color: string; Icon: LucideIcon }
> = {
  NEW: { label: "Novo lead", color: "#8b5cf6", Icon: Sparkles },
  ACTIVE: { label: "Em atendimento", color: "#22c55e", Icon: MessageCircle },
  WAITING: { label: "Aguardando atendimento", color: "#f59e0b", Icon: Clock },
  FINISHED: { label: "Finalizado", color: "#6b7280", Icon: CheckCircle2 },
};
import { Instance } from "../types";
import { OrganizationLogo } from "./organization-logo";

interface LeadBoxConversation extends Conversation {
  lead: Lead & {
    metrics?: LeadMetricsView | null;
    triggers?: { isActive: boolean }[];
    /** Card de acompanhamento ativo (spec 0193): só para mostrar o atalho. */
    actions?: { id: string; subActions?: { isDone: boolean }[] }[];
    leadTags?: {
      tag: {
        id: string;
        name: string;
        color: string | null;
        slug: string;
      };
    }[];
  };
  lastMessage?: any;
}

interface UserBloxProps {
  item: LeadBoxConversation;
  lastMessage: {
    body: string | null;
    createdAt: Date | undefined;
    mimetype?: string | null;
    fileName?: string | null;
    /** Quem mandou a última mensagem: false = o lead. */
    fromMe?: boolean;
  } | null;
  instance?: Instance | null;
  unreadCount?: number;
  /** Destaque animado de "sem resposta" — só com a ordenação "Sem resposta" ativa. */
  highlightAwaitingReply?: boolean;
  /** Empresa e funil do contato, na visão "Todas as empresas" (spec 0160, RF-3). */
  origin?: LeadBoxOrigin;
  /** Conta do Instagram da conversa ("@conta"), quando a empresa tem mais de uma (spec 0179, RF-6). */
  instagramAccountLabel?: string | null;
}

export interface LeadBoxOrigin {
  /** `null` em "Todos os funis": a empresa é a ativa, o selo mostra só o funil. */
  organization: { name: string; logo: string | null } | null;
  trackingName: string;
}


const MOBILE_MEDIA_QUERY = "(max-width: 1023.98px)";
const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";
const CARD_OPEN_ANIMATION_MS = 320;
const CARD_OPEN_NAVIGATE_DELAY_MS = 240;

export function LeadBox({
  item,
  lastMessage,
  instance,
  unreadCount,
  highlightAwaitingReply = false,
  origin,
  instagramAccountLabel,
}: UserBloxProps) {
  const router = useRouter();
  const journey = journeyProgress(item.lead.actions);
  const { conversationId, trackingId } = useParams<{
    conversationId: string;
    trackingId?: string;
  }>();
  const searchParams = useSearchParams();
  const markRead = useMutationMarkReadMessage();
  const heat = item.lead.metrics
    ? computeLeadHeat({
        metrics: item.lead.metrics,
        createdAt: item.lead.createdAt,
        lastInboundAt: item.lead.lastInboundAt,
      })
    : null;
  // Última mensagem da conversa é do lead: ninguém respondeu ainda. Olhar a
  // mensagem em si — os carimbos do lead não mudam em todo envio.
  const isAwaitingReply = lastMessage?.fromMe === false;
  const leadTriggers = item.lead.triggers ?? [];
  // Ícone de gatilho: abre a conversa já com o popup "Gatilho do lead" (spec 0038).
  const openLeadTriggers = () => {
    const params = new URLSearchParams(searchParams.toString());
    params.delete("pin");
    params.set(LEAD_SCREEN_PARAM, "leadTriggers");
    const basePath = trackingId ? item.id : `/tracking-chat/${item.id}`;
    router.push(`${basePath}?${params.toString()}`);
  };
  const hasActiveTrigger = leadTriggers.some((trigger) => trigger.isActive);
  // Popover de mover fluxo/tracking + status (alinhado ao "Detalhes do Lead").
  // O `useMutationLeadUpdate` já invalida `conversations.list[trackingId]`,
  // então o card some/aparece da lista automaticamente quando o fluxo muda.
  const [flowPopoverOpen, setFlowPopoverOpen] = useState(false);
  const updateLead = useMutationLeadUpdate(item.lead.id, item.lead.trackingId);
  const qc = useQueryClient();

  // Toggle de favorito — anexa/destaca a tag canônica "Favoritas" do lead.
  // O backend (leads.toggleFavorite) trata create-on-demand da tag, dedup
  // de variantes ("VIP Stars" etc.) e logActivity. UI invalida a lista de
  // conversas pra refletir o estado novo (e respeitar filtro "Favoritas").
  const favoriteMutation = useMutation(
    orpc.leads.toggleFavorite.mutationOptions({
      onSuccess: (res) => {
        toast.success(
          res.isFavorite ? "Lead favoritado" : "Removido dos favoritos",
          { position: "bottom-right" },
        );
        qc.invalidateQueries({ queryKey: ["conversations.list"] });
        qc.invalidateQueries({ queryKey: orpc.leads.list.queryKey() });
      },
      onError: () => {
        toast.error("Não foi possível favoritar agora — tente novamente.", {
          position: "bottom-right",
        });
      },
    }),
  );

  const handleChangeFlow = (newTrackingId: string, newStatusId: string) => {
    updateLead.mutate(
      {
        id: item.lead.id,
        trackingId: newTrackingId,
        statusId: newStatusId,
      },
      {
        onSuccess: () => {
          setFlowPopoverOpen(false);
        },
      },
    );
  };

  const [isOpening, setIsOpening] = useState(false);
  const handleClick = useCallback(() => {
    // IMPORTANTE: limpa `pin=1` ao navegar entre LeadBoxes. Esse param só
    // deve ficar setado quando vier do ícone do canal no kanban (UX: pin-
    // to-top é exclusivo desse caminho). Sem essa limpeza, navegando de
    // uma conversa pra outra dentro de /tracking-chat herdaria o pin
    // anterior e subiria todas que o user abrisse.
    const cleanParams = new URLSearchParams(searchParams.toString());
    cleanParams.delete("pin");
    const qs = cleanParams.toString();
    const basePath = trackingId ? item.id : `/tracking-chat/${item.id}`;
    const target = qs ? `${basePath}?${qs}` : basePath;
    // Na visão unificada não há instância de um funil só; marcar como lida vale do mesmo jeito.
    if (unreadCount && unreadCount > 0 && (instance || origin)) {
      markRead.mutate({
        conversationId: item.id,
      });
    }

    // No celular a conversa troca de tela: a navegação espera a animação do card (já pré-carregando a rota).
    const isMobile = window.matchMedia(MOBILE_MEDIA_QUERY).matches;
    const prefersReducedMotion = window.matchMedia(REDUCED_MOTION_QUERY).matches;
    if (prefersReducedMotion) {
      router.push(target);
      return;
    }
    setIsOpening(true);
    window.setTimeout(() => setIsOpening(false), CARD_OPEN_ANIMATION_MS);
    if (!isMobile) {
      router.push(target);
      return;
    }
    router.prefetch(target);
    window.setTimeout(() => router.push(target), CARD_OPEN_NAVIGATE_DELAY_MS);
  }, [router, item, unreadCount, instance, origin, markRead, searchParams, trackingId]);

  const selected = item.id === conversationId;
  const hasSeen = !unreadCount || unreadCount === 0;


  const goToLead = (e: any) => {
    e.stopPropagation();
    router.replace(`/contatos/${item.lead.id}`);
  };

  return (
    <>
      <div
        onClick={handleClick}
        className={cn(
          // Card base — sempre aplica
          "w-full group relative flex items-center space-x-3 p-3 cursor-pointer rounded-lg transition",
          // Estado "selected" (conversa aberta no momento) reforçado:
          // background mais sólido + ring violeta sutil + sombra discreta.
          selected
            ? "bg-accent-foreground/10 shadow-sm"
            : "bg-accent-foreground/2 hover:bg-accent-foreground/5",
          // Abrir a conversa não é responder: o destaque só sai com mensagem enviada.
          highlightAwaitingReply && isAwaitingReply && "animate-awaiting-reply",
          isOpening && "lead-card-opening",
        )}
      >
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-3 overflow-hidden">
            {/* Avatar com o anel da temperatura calculada (spec 0035,
                RF-10) e o selo do canal no canto. */}
            <div className="relative shrink-0">
              {/* Pra grupos, a foto está em `conversation.profilePicUrl`
                  (não em `lead.profile`). */}
              <HeatRing size={52} variant="color" heat={heat}>
                <AvatarLead
                  className="size-full md:size-full"
                  Lead={{
                    ...item.lead,
                    profile:
                      item.lead.profile ??
                      (item.profilePicUrl as string | null | undefined) ??
                      null,
                  }}
                />
              </HeatRing>
              <ConversationChannelBadge channel={item.channel} leadSource={item.lead.source} />
            </div>
            <div className="focus:outline-none">
              <div className="flex flex-col mb-1 max-w-full truncate">
                <Tooltip>
                  <TooltipTrigger asChild>
                    <p
                      className={cn(
                        "text-sm font-medium line-clamp-2 flex items-center gap-1.5",
                        // Leads arquivados aparecem em busca com nome em
                        // VERMELHO — visualmente distintos dos ativos
                        // pra usuário saber "esse aqui está arquivado".
                        item.lead.isArchived && "text-destructive",
                      )}
                    >
                      {/* Badge "Arquivado" — aparece quando o lead foi
                          arquivado. Em modo padrão ele nem aparece na
                          lista; mas no filtro "Arquivados" OU em busca
                          (search field) ele aparece — daí o badge. */}
                      {item.lead.isArchived && (
                        <span className="inline-flex items-center rounded bg-destructive/15 text-destructive dark:text-destructive text-[9px] px-1 py-0.5 font-semibold shrink-0">
                          Arquivado
                        </span>
                      )}
                      {/* Badge "Grupo" + ícone quando a conversa é
                          um grupo do WhatsApp. Schema: `Conversation.isGroup`
                          (já existia) + `groupSubject` + `groupParticipantsCount`
                          (novos campos opcionais). Visual sutil — não ofusca o
                          nome do lead/grupo. */}
                      {item.isGroup && (
                        <span
                          className="inline-flex items-center gap-0.5 rounded bg-success/15 text-success dark:text-success text-[9px] px-1 py-0.5 font-semibold shrink-0"
                          title={
                            (item as any).groupParticipantsCount
                              ? `Grupo com ${(item as any).groupParticipantsCount} participantes`
                              : "Grupo do WhatsApp"
                          }
                        >
                          <UsersIcon className="size-2.5" /> Grupo
                        </span>
                      )}
                      {item.isGroup && (item as any).groupSubject
                        ? (item as any).groupSubject
                        : item.lead.name}
                    </p>
                  </TooltipTrigger>
                  <TooltipContent>
                    <p>{item.lead.name}</p>
                  </TooltipContent>
                </Tooltip>
                {origin && <LeadOriginLabel origin={origin} />}
                {instagramAccountLabel && (
                  <span className="mt-0.5 block truncate text-[10px] text-pink-500" title={`Conversa pela conta ${instagramAccountLabel}`}>
                    via {instagramAccountLabel}
                  </span>
                )}
                {/* Telefone removido — WhatsApp não mostra abaixo do
                    nome. Se precisar consultar, fica no header da
                    conversa + popover de detalhes do lead. */}
              </div>

              {lastMessage && (() => {
                // Preview unificado: cobre ligação (perdida ou normal),
                // mensagem apagada, foto/áudio/vídeo/figurinha/arquivo,
                // localização, contato e texto puro (com emojis).
                const preview = getMessagePreview(lastMessage);
                const Icon = preview.icon;
                return (
                  <div className="flex items-center gap-1">
                    {Icon && (
                      <Icon
                        className={cn(
                          "size-3 shrink-0",
                          preview.danger
                            ? "text-destructive"
                            : "text-muted-foreground",
                        )}
                      />
                    )}
                    <p
                      className={cn(
                        "text-xs font-light line-clamp-1",
                        preview.italic && "italic",
                        preview.danger
                          ? "text-destructive"
                          : hasSeen
                            ? "text-muted-foreground"
                            : "",
                      )}
                    >
                      {preview.label}
                    </p>
                  </div>
                );
              })()}
            </div>
          </div>
          <div className="mt-1">
            <ListTags
              tags={item.lead.leadTags}
              leadId={item.lead.id}
              trackingId={item.trackingId}
            />
          </div>
        </div>
        <div className="flex flex-col items-end justify-between h-full min-w-15 py-1">
          <div className="flex items-center gap-1">
            {/* Estrela de favoritar — visual igual ao pin do WhatsApp.
                FAVORITE no ÓRBITA é uma tag canônica "Favoritas" (slug
                `favoritas`) anexada ao lead. Mesma heurística do filtro
                `favoritesOnly` em `conversation/list.ts`. O toggle real
                chama `leads.toggleFavorite` (create-on-demand da tag +
                logActivity no backend). */}
            <FavoriteStar
              isFavorite={isFavoriteLead(item.lead.leadTags)}
              disabled={favoriteMutation.isPending}
              onClick={(e) => {
                e.stopPropagation();
                favoriteMutation.mutate({ leadId: item.lead.id });
              }}
            />
            <p className="text-[10px] font-light">
              <FormatTime date={lastMessage?.createdAt || item.createdAt} />
            </p>
            <ArrowUpRightIcon
              onClick={goToLead}
              className="size-4 text-muted-foreground"
            />
          </div>
          <div className="flex items-center gap-x-1.5 h-full overflow-hidden">
            {unreadCount && unreadCount >= 1 ? (
              <Badge
                variant={"secondary"}
                className="text-[9px] h-5 bg-success hover:bg-success text-white border-none"
              >
                {unreadCount}
              </Badge>
            ) : null}
          </div>
          <div className="flex items-center gap-x-2">
            {(item.lead.actions?.length ?? 0) > 0 && (
              <Tooltip>
                <TooltipTrigger asChild>
                  <button
                    type="button"
                    aria-label="Abrir acompanhamento do cliente"
                    onPointerDown={(event) => event.stopPropagation()}
                    onClick={(event) => {
                      event.stopPropagation();
                      router.push(clientPanelHref(item.lead.id));
                    }}
                    className="flex items-center gap-0.5 text-[11px] tabular-nums text-muted-foreground hover:text-foreground"
                  >
                    <ListChecks className="size-3.5" />
                    {journey.total > 0 && `${journey.done}/${journey.total}`}
                  </button>
                </TooltipTrigger>
                <TooltipContent>
                  <p>Acompanhamento</p>
                </TooltipContent>
              </Tooltip>
            )}
            {item.lead.statusFlow &&
              STATUS_FLOW_CONFIG[item.lead.statusFlow] &&
              (() => {
                const { label, color, Icon } =
                  STATUS_FLOW_CONFIG[item.lead.statusFlow];
                return (
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Icon className="size-3" style={{ color }} />
                    </TooltipTrigger>
                    <TooltipContent>
                      <p>{label}</p>
                    </TooltipContent>
                  </Tooltip>
                );
              })()}
            {leadTriggers.length > 0 && (
              <Tooltip>
                <TooltipTrigger asChild>
                  <button
                    type="button"
                    aria-label="Abrir gatilho do lead"
                    onPointerDown={(event) => event.stopPropagation()}
                    onClick={(event) => {
                      event.stopPropagation();
                      openLeadTriggers();
                    }}
                    className={hasActiveTrigger ? "text-success" : "text-muted-foreground hover:text-foreground"}
                  >
                    <TriggerIcon className="size-3.5" isSpinning={hasActiveTrigger} />
                  </button>
                </TooltipTrigger>
                <TooltipContent>
                  <p>{hasActiveTrigger ? "Gatilho do lead ligado" : "Gatilho do lead desligado"}</p>
                </TooltipContent>
              </Tooltip>
            )}
            {/* Trocar fluxo/tracking — abre o mesmo popover usado em
                "Detalhes do Lead". stopPropagation evita que o clique no
                ícone também acione o `handleClick` do card (que navega
                pra conversa). O `pointerdown` também é interceptado pra
                cobrir o disparo do Popover do Radix.
                NÃO uso `<Tooltip>` aqui porque o `PopoverTrigger asChild`
                já precisa do botão como child direto — wrapping em
                Tooltip quebra o anchor. `title` HTML nativo cobre o
                hint sem entrar em conflito. */}
            <SelectTrackingPopover
              currentTrackingId={item.lead.trackingId}
              currentStatusId={item.lead.statusId}
              onSubmit={handleChangeFlow}
              isLoading={updateLead.isPending}
              open={flowPopoverOpen}
              onOpenChange={setFlowPopoverOpen}
            >
              <button
                type="button"
                title="Trocar fluxo / tracking"
                aria-label="Trocar fluxo / tracking"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  setFlowPopoverOpen(true);
                }}
                className="text-muted-foreground hover:text-foreground transition-colors"
              >
                <GitBranch className="size-3" />
              </button>
            </SelectTrackingPopover>
          </div>
        </div>
      </div>
    </>
  );
}

function FormatTime({ date }: { date: Date }) {
  if (isToday(date)) {
    return format(date, "HH:mm");
  }
  if (isYesterday(date)) {
    return "Ontem";
  }
  return format(date, "dd/MM/yy");
}

/**
 * Heurística pra detectar se um lead já tem a tag "Favoritas". Bate com
 * a mesma lógica do filtro `favoritesOnly` em `conversation/list.ts` —
 * nome ou slug da tag contendo "favorit" ou "star" (case-insensitive).
 * Se o usuário cadastrou uma tag com outro nome (ex: "VIP"), não conta.
 */
function isFavoriteLead(
  leadTags?: { tag: { name: string; slug: string } }[] | null,
): boolean {
  if (!leadTags?.length) return false;
  return leadTags.some(({ tag }) => {
    const n = tag.name?.toLowerCase() ?? "";
    const s = tag.slug?.toLowerCase() ?? "";
    return /favorit|star/.test(n) || /favorit|star/.test(s);
  });
}

/**
 * Botão estrela posicionado ao lado da data — mesmo lugar do "pin" no
 * WhatsApp. Visual: estrela cheia amarela quando favoritada, contorno
 * cinza quando não. Click atual mostra toast "Em breve" — toggle real
 * vem em sprint dedicada (depende de adicionar mutation pra criar/anexar
 * tag "Favoritas" sob demanda).
 */
function FavoriteStar({
  isFavorite,
  onClick,
  disabled,
}: {
  isFavorite: boolean;
  onClick: (e: MouseEvent<HTMLButtonElement>) => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      aria-label={isFavorite ? "Remover dos favoritos" : "Favoritar conversa"}
      title={isFavorite ? "Favoritada" : "Favoritar"}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={onClick}
      disabled={disabled}
      className="text-muted-foreground hover:text-warning transition-colors disabled:opacity-50 disabled:cursor-wait"
    >
      <Star
        className={
          isFavorite
            ? "size-3.5 fill-warning text-warning"
            : "size-3.5"
        }
      />
    </button>
  );
}

function LeadOriginLabel({ origin }: { origin: LeadBoxOrigin }) {
  const { organization, trackingName } = origin;
  if (!organization) {
    return (
      <span className="mt-0.5 block truncate text-[10px] text-muted-foreground" title={trackingName}>
        {trackingName}
      </span>
    );
  }
  return (
    <span
      className="mt-0.5 flex min-w-0 items-center gap-1 text-[10px] text-muted-foreground"
      title={`${organization.name} · ${trackingName}`}
    >
      <OrganizationLogo organization={organization} className="size-3.5 text-[7px]" />
      <span className="truncate font-medium text-foreground/80">{organization.name}</span>
      <span className="truncate">· {trackingName}</span>
    </span>
  );
}
