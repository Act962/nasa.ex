"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { ChevronLeftIcon, ChevronRightIcon, ExternalLinkIcon, SearchIcon, Settings2Icon } from "lucide-react";
import { debounce, parseAsArrayOf, parseAsInteger, parseAsString, useQueryStates } from "nuqs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useDebouncedValue } from "@/hooks/use-debounced";
import { cn } from "@/lib/utils";
import { useJourneyBoard } from "../../hooks/use-lead-client-panel";
import { journeyConfigHref } from "../../lib/client-journey-include";
import { AddClientDialog } from "./add-client-dialog";
import { JourneyBoardFilters } from "./journey-board-filters";
import { JourneyClientRow } from "./journey-client-row";
import { JOURNEY_PANEL_CLASS, JourneyPage } from "./journey-page";

// Uma jornada (spec 0193, RF-21): etapas em abas e uma linha por cliente, os atrasados primeiro.
// Etapa, busca, filtros e página ficam na URL: ao voltar da ficha do cliente, a lista reaparece igual.

const SEARCH_DELAY_MS = 300;
const QUERY_PARSERS = {
  etapa: parseAsString,
  busca: parseAsString.withDefault(""),
  de: parseAsString.withDefault(""),
  ate: parseAsString.withDefault(""),
  tags: parseAsArrayOf(parseAsString).withDefault([]),
  pessoas: parseAsArrayOf(parseAsString).withDefault([]),
  pagina: parseAsInteger.withDefault(1),
};

function StageTabs({ stages, totalCount, value, onChange }: { stages: { id: string; name: string; clientCount: number }[]; totalCount: number; value: string | null; onChange: (stageId: string | null) => void }) {
  const selectedRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    selectedRef.current?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [value]);
  const tabs = [{ id: null as string | null, name: "Todos", clientCount: totalCount }, ...stages];
  return (
    // O esmaecido na borda mostra que há mais etapas ao lado; a folga no fim deixa a última visível.
    <div className="overflow-hidden rounded-full bg-card shadow-xs">
      <div className="flex gap-1 overflow-x-auto p-1 [scrollbar-width:none] max-@2xl:pr-10 max-@2xl:[mask-image:linear-gradient(to_right,black_calc(100%-3rem),transparent)] [&::-webkit-scrollbar]:hidden">
        {tabs.map((tab) => {
          const isSelected = tab.id === value;
          return (
            <button
              key={tab.id ?? "all"}
              ref={isSelected ? selectedRef : undefined}
              type="button"
              aria-pressed={isSelected}
              onClick={() => onChange(tab.id)}
              className={cn(
                "shrink-0 rounded-full px-3.5 py-2 text-sm font-medium whitespace-nowrap transition-colors @2xl:grow",
                isSelected ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {tab.name}
              <span className="ml-1.5 tabular-nums opacity-65">{tab.clientCount}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function Pager({ page, pageCount, pageSize, rowCount, onChange }: { page: number; pageCount: number; pageSize: number; rowCount: number; onChange: (page: number) => void }) {
  if (pageCount <= 1) return null;
  const firstRow = (page - 1) * pageSize + 1;
  return (
    <nav aria-label="Páginas" className="mt-3 flex items-center justify-between gap-3">
      <p className="text-[13px] text-muted-foreground tabular-nums">
        {firstRow} a {Math.min(page * pageSize, rowCount)} de {rowCount}
      </p>
      <div className="flex items-center gap-2">
        <Button type="button" variant="outline" size="icon" disabled={page <= 1} onClick={() => onChange(page - 1)} aria-label="Página anterior">
          <ChevronLeftIcon />
        </Button>
        <span className="text-[13px] tabular-nums">
          {page} de {pageCount}
        </span>
        <Button type="button" variant="outline" size="icon" disabled={page >= pageCount} onClick={() => onChange(page + 1)} aria-label="Próxima página">
          <ChevronRightIcon />
        </Button>
      </div>
    </nav>
  );
}

export function JourneyBoard({ workspaceId }: { workspaceId: string }) {
  const [query, setQuery] = useQueryStates(QUERY_PARSERS);
  const debouncedSearch = useDebouncedValue(query.busca, SEARCH_DELAY_MS);
  const { board, error, isLoading, isFetching } = useJourneyBoard(workspaceId, {
    search: debouncedSearch,
    stageId: query.etapa,
    from: query.de,
    to: query.ate,
    tagIds: query.tags,
    userIds: query.pessoas,
    page: query.pagina,
  });
  const homeLabel = board?.labels.panelLabel ?? "Acompanhamento";
  const hasFilters = !!(debouncedSearch || query.de || query.ate || query.tags.length || query.pessoas.length);

  const changePage = (page: number) => {
    void setQuery({ pagina: page });
    window.scrollTo({ top: 0 });
  };

  return (
    <JourneyPage
      title={board?.name ?? "Jornada"}
      backHref="/acompanhamento"
      backLabel={homeLabel}
      actions={
        board && (
          <>
            <Button asChild variant="outline" className="shrink-0 max-@2xl:hidden">
              <Link href={`/workspaces/${board.id}`}>
                Abrir no Workspace
                <ExternalLinkIcon />
              </Link>
            </Button>
            {board.canConfigure && (
              <Button asChild variant="outline" size="icon" className="shrink-0">
                <Link href={journeyConfigHref(board.id)} aria-label="Configurar jornada" title="Configurar jornada">
                  <Settings2Icon />
                </Link>
              </Button>
            )}
            <AddClientDialog boards={[{ id: board.id, name: board.name }]} isLabelHiddenWhenNarrow />
          </>
        )
      }
    >
      {isLoading && <p className="text-sm text-muted-foreground">Carregando…</p>}
      {error && !board && <p className="text-sm text-muted-foreground">{error.message}</p>}
      {board && (
        <>
          <StageTabs stages={board.stages} totalCount={board.clientCount} value={query.etapa} onChange={(stageId) => void setQuery({ etapa: stageId, pagina: null })} />
          <div className="my-3.5 flex gap-2">
            <div className="relative min-w-0 flex-1">
              <SearchIcon className="pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={query.busca}
                onChange={(event) => void setQuery({ busca: event.target.value || null, pagina: null }, { limitUrlUpdates: debounce(SEARCH_DELAY_MS) })}
                placeholder="Buscar nesta jornada"
                aria-label="Buscar nesta jornada"
                className="h-11 rounded-full bg-card pl-10"
              />
            </div>
            <JourneyBoardFilters
              value={{ from: query.de, to: query.ate, tagIds: query.tags, userIds: query.pessoas }}
              tags={board.tags}
              people={board.people}
              onChange={(filters) =>
                void setQuery({
                  ...(filters.from !== undefined ? { de: filters.from || null } : {}),
                  ...(filters.to !== undefined ? { ate: filters.to || null } : {}),
                  ...(filters.tagIds !== undefined ? { tags: filters.tagIds.length ? filters.tagIds : null } : {}),
                  ...(filters.userIds !== undefined ? { pessoas: filters.userIds.length ? filters.userIds : null } : {}),
                  pagina: null,
                })
              }
            />
          </div>
          {board.rows.length > 0 ? (
            <ul className={cn(JOURNEY_PANEL_CLASS, "transition-opacity", isFetching && "opacity-70")}>
              {board.rows.map((row) => (
                <JourneyClientRow key={row.actionId} row={row} />
              ))}
            </ul>
          ) : (
            <p className="rounded-[20px] border border-dashed p-6 text-center text-sm text-muted-foreground">
              {hasFilters ? "Ninguém com esses filtros." : query.etapa ? "Nenhum cliente nesta etapa." : "Nenhum cliente ainda. Use “Colocar cliente” para começar."}
            </p>
          )}
          <Pager page={board.page} pageCount={board.pageCount} pageSize={board.pageSize} rowCount={board.rowCount} onChange={changePage} />
        </>
      )}
    </JourneyPage>
  );
}
