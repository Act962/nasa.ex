"use client";

import { useState } from "react";
import Link from "next/link";
import { SearchIcon } from "lucide-react";
import { Input } from "@/components/ui/input";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { useDebouncedValue } from "@/hooks/use-debounced";
import { cn } from "@/lib/utils";
import { useJourneyHome } from "../../hooks/use-lead-client-panel";
import { clientPanelHref, journeyBoardHref } from "../../lib/client-journey-include";
import { NewBoardDialog } from "../client-journey-config/new-board-dialog";
import { AddClientDialog } from "./add-client-dialog";
import { JourneyClientRow } from "./journey-client-row";
import { JOURNEY_PANEL_CLASS, JourneyPage, JourneySectionTitle } from "./journey-page";
import { LeadSearchResults } from "./lead-search-results";

// Início do Acompanhamento (spec 0193, RF-21): um cartão por jornada, os últimos colocados e quem precisa de atenção.

const SEARCH_DELAY_MS = 300;
type HomeBoard = NonNullable<ReturnType<typeof useJourneyHome>["home"]>["boards"][number];

function BoardCard({ board }: { board: HomeBoard }) {
  return (
    <Link href={journeyBoardHref(board.id)} className={cn(JOURNEY_PANEL_CLASS, "block px-4 py-4 transition-shadow hover:shadow-md @2xl:px-5")}>
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-3 @2xl:mb-3.5">
        <h3 className="min-w-0 truncate text-[17px] font-semibold">{board.name}</h3>
        <p className="text-sm text-muted-foreground">
          {board.clientCount} {board.clientCount === 1 ? "cliente" : "clientes"} ·{" "}
          {board.overdueCount > 0 ? <span className="font-medium text-destructive">{board.overdueCount} com atraso</span> : "em dia"}
        </p>
      </div>
      <ol className="@2xl:flex @2xl:gap-1 @2xl:overflow-x-auto">
        {board.stages.map((stage) => (
          <li
            key={stage.id}
            className="flex items-center justify-between gap-3 border-t py-2 @2xl:block @2xl:min-w-28 @2xl:flex-1 @2xl:border-t-0 @2xl:bg-muted @2xl:px-3 @2xl:first:rounded-l-xl @2xl:last:rounded-r-xl"
          >
            <span className="min-w-0 truncate text-sm @2xl:hidden">{stage.name}</span>
            <strong className={cn("block font-semibold tabular-nums @2xl:text-xl", stage.clientCount === 0 && "text-muted-foreground/70")}>{stage.clientCount}</strong>
            <span className="hidden truncate text-[13px] text-muted-foreground @2xl:block">{stage.name}</span>
          </li>
        ))}
      </ol>
    </Link>
  );
}

export function JourneyHome() {
  const { home, isLoading } = useJourneyHome();
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search, SEARCH_DELAY_MS);
  const isSearching = search.trim().length > 0 && debouncedSearch.trim().length > 0;

  return (
    <JourneyPage
      title={home?.labels.panelLabel ?? "Acompanhamento"}
      leading={<SidebarTrigger className="shrink-0 md:hidden" />}
      actions={home && <AddClientDialog boards={home.boards} />}
    >
      <div className="relative">
        <SearchIcon className="pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Buscar cliente por nome ou telefone"
          aria-label="Buscar cliente por nome ou telefone"
          inputMode="search"
          className="h-11 rounded-full bg-card pl-10"
        />
      </div>

      {isSearching && (
        <div className={cn(JOURNEY_PANEL_CLASS, "mt-3")}>
          <LeadSearchResults
            search={debouncedSearch}
            renderLead={(lead, details) => {
              const journey = lead.journeys[0];
              return (
                <Link href={clientPanelHref(lead.id, journey?.workspaceId)} className="block px-4 py-3 hover:bg-muted @2xl:px-5">
                  <span className="block truncate font-medium">{lead.name}</span>
                  <span className="block truncate text-[13px] text-muted-foreground">
                    {journey ? lead.journeys.map((item) => `${item.boardName} · ${item.stageName ?? "sem etapa"}`).join("; ") : `Fora do acompanhamento · ${details}`}
                  </span>
                </Link>
              );
            }}
          />
        </div>
      )}

      {isLoading && <p className="mt-6 text-sm text-muted-foreground">Carregando…</p>}
      {home && !isSearching && (
        <>
          <JourneySectionTitle action={home.canConfigure && <NewBoardDialog />}>Suas jornadas</JourneySectionTitle>
          {home.boards.length === 0 && (
            <p className="rounded-[20px] border border-dashed p-6 text-center text-sm text-muted-foreground">
              {home.canConfigure
                ? "Crie a primeira jornada para definir as etapas, o checklist e as mensagens que o cliente recebe."
                : "Nenhuma jornada criada ainda. Peça ao administrador da empresa para criar a primeira."}
            </p>
          )}
          <div className="space-y-3">
            {home.boards.map((board) => (
              <BoardCard key={board.id} board={board} />
            ))}
          </div>
          {home.recent.length > 0 && (
            <>
              <JourneySectionTitle>Colocados por último</JourneySectionTitle>
              <ul className={JOURNEY_PANEL_CLASS}>
                {home.recent.map((row) => (
                  <JourneyClientRow key={row.actionId} row={row} isBoardNameVisible isAddedAtVisible />
                ))}
              </ul>
            </>
          )}
          {home.attention.length > 0 && (
            <>
              <JourneySectionTitle hint="com item vencido, em qualquer jornada">Precisam de atenção</JourneySectionTitle>
              <ul className={JOURNEY_PANEL_CLASS}>
                {home.attention.map((row) => (
                  <JourneyClientRow key={row.actionId} row={row} isBoardNameVisible />
                ))}
              </ul>
              {home.overdueTotal > home.attention.length && (
                <p className="mt-2 text-[13px] text-muted-foreground">
                  Mais {home.overdueTotal - home.attention.length} com atraso. Abra a jornada para ver todos.
                </p>
              )}
            </>
          )}
        </>
      )}
    </JourneyPage>
  );
}
