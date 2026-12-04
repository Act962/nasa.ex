"use client";

import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { StarIcon, XIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { ParticipantsSwitcher } from "@/features/trackings/components/filters/participant-switcher";
import { StatusFlowFilter } from "@/features/trackings/components/filters/status-flow-filter";
import { TemperatureFilter } from "@/features/trackings/components/filters/temperature-filter";
import { ConversationSorter } from "./conversation-sorter";
import { ConversationTagFilter } from "./conversation-tag-filter";
import { useConversationFilters } from "../hooks/use-conversation-filters";

interface ConversationTagSelection {
  selectedTagIds: string[];
  onSelectedTagIdsChange: (tagIds: string[]) => void;
}

interface ConversationFiltersPanelProps extends ConversationTagSelection {
  trackingId: string | null;
  /** Botão que abre o painel — pill no desktop, tab no mobile. */
  trigger: ReactNode;
}

/**
 * Painel de filtros avançados da lista de conversas (spec 0011).
 *
 * O gatilho vem de fora justamente pra que desktop e mobile compartilhem
 * este conteúdo sem duplicar a marcação — só a aparência do botão muda.
 *
 * Responsável, Temperatura e Status são os componentes do board, sem
 * cópia: eles leem e escrevem as mesmas chaves de URL (D-3). A ordenação
 * é própria do chat, porque tem direção e o board não tem (D-5).
 *
 * `modal={false}` é necessário, não estético: cada controle interno abre
 * o próprio popover/dropdown, e o modo modal prenderia o foco no painel,
 * impedindo a interação com esses filhos.
 */
export function ConversationFiltersPanel({
  trackingId,
  trigger,
  selectedTagIds,
  onSelectedTagIdsChange,
}: ConversationFiltersPanelProps) {
  return (
    <Popover modal={false}>
      <PopoverTrigger asChild>{trigger}</PopoverTrigger>
      <PopoverContent
        align="start"
        sideOffset={8}
        collisionPadding={12}
        className="w-64 p-2"
      >
        <ConversationFiltersContent
          trackingId={trackingId}
          tagSelection={{ selectedTagIds, onSelectedTagIdsChange }}
        />
      </PopoverContent>
    </Popover>
  );
}

/**
 * Conteúdo dos filtros avançados, sem invólucro: popover no desktop, gaveta no celular.
 * Sem `tagSelection` a linha de Tags some: a gaveta do celular tem a própria lista de etiquetas.
 */
export function ConversationFiltersContent({
  trackingId,
  tagSelection,
}: {
  trackingId: string | null;
  tagSelection?: ConversationTagSelection;
}) {
  const {
    sortBy,
    sortDirection,
    setSortBy,
    setSortDirection,
    favoritesOnly,
    setFavoritesOnly,
    activeCount,
    clearAll,
  } = useConversationFilters();
  const hasTagSelection = (tagSelection?.selectedTagIds.length ?? 0) > 0;

  return (
    <>
      <div className="flex items-center justify-between px-1 pb-2">
        <span className="text-xs font-medium text-muted-foreground">
          Filtrar conversas
        </span>
        {(activeCount > 0 || hasTagSelection) && (
          <button
            type="button"
            onClick={() => {
              clearAll();
              tagSelection?.onSelectedTagIdsChange([]);
            }}
            className="flex items-center gap-1 rounded-sm px-1 py-0.5 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          >
            <XIcon className="size-3" />
            Limpar
          </button>
        )}
      </div>

      {/* `[&>button]:w-full` estica os controles do board, que nascem com
          largura automática pra viver numa toolbar horizontal. */}
      <div className="flex flex-col gap-1 [&>button]:w-full [&>div>button]:w-full">
        {trackingId && <ParticipantsSwitcher trackingId={trackingId} />}
        <TemperatureFilter />
        <StatusFlowFilter />
        {tagSelection && (
          <ConversationTagFilter
            variant="row"
            trackingId={trackingId}
            selectedTagIds={tagSelection.selectedTagIds}
            onSelectedTagIdsChange={tagSelection.onSelectedTagIdsChange}
          />
        )}
        <Button
          variant="outline"
          size="sm"
          aria-pressed={favoritesOnly}
          onClick={() => setFavoritesOnly(!favoritesOnly)}
          className={cn(
            "w-full justify-start",
            favoritesOnly && "border-primary bg-primary/10 text-primary",
          )}
        >
          <StarIcon className={cn("size-4", favoritesOnly && "fill-current")} />
          Favoritas
        </Button>
        <ConversationSorter
          sortBy={sortBy}
          sortDirection={sortDirection}
          onSortByChange={setSortBy}
          onSortDirectionChange={setSortDirection}
          className="w-full justify-start"
        />
      </div>
    </>
  );
}
