"use client";

import { useState } from "react";
import dayjs from "dayjs";
import Link from "next/link";
import { ChevronRightIcon, SearchIcon } from "lucide-react";
import { Input } from "@/components/ui/input";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { useDebouncedValue } from "@/hooks/use-debounced";
import { cn } from "@/lib/utils";
import { useClientJourneyList } from "../hooks/use-lead-client-panel";
import { clientPanelHref } from "../lib/client-journey-include";
import { JourneyDashboard } from "./journey-dashboard";

// Tela "Acompanhamento" (spec 0193): achar o cliente pelo celular em um toque e abrir direto o que falta.

const SEARCH_DELAY_MS = 300;

export function ClientJourneyList() {
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search, SEARCH_DELAY_MS);
  const { items, hasBoard, labels, isLoading, isFetching } = useClientJourneyList(debouncedSearch);
  const title = labels?.panelLabel ?? "Acompanhamento";

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-3 px-3 py-3 sm:px-6 sm:py-6">
      <header className="flex items-center gap-2">
        <SidebarTrigger className="shrink-0 md:hidden" />
        <h1 className="text-lg font-semibold">{title}</h1>
      </header>

      <JourneyDashboard />

      <div className="relative">
        <SearchIcon className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Nome ou telefone"
          inputMode="search"
          className="h-12 rounded-full pl-9 text-base"
        />
      </div>

      {!hasBoard && (
        <p className="text-sm text-muted-foreground">
          Nenhum funil tem acompanhamento configurado. No funil, abra Personalizar board › Acompanhamento do cliente.
        </p>
      )}
      {isLoading && <p className="text-sm text-muted-foreground">Carregando…</p>}
      {!isLoading && hasBoard && items.length === 0 && (
        <p className="text-sm text-muted-foreground">{debouncedSearch ? "Ninguém encontrado." : "Nenhum cliente em acompanhamento ainda."}</p>
      )}

      <ul className={cn("divide-y overflow-hidden rounded-xl border", isFetching && "opacity-70", items.length === 0 && "hidden")}>
        {items.map((item) => {
          const isToday = item.nextAppointmentAt && dayjs(item.nextAppointmentAt).isSame(dayjs(), "day");
          return (
            <li key={item.leadId}>
              <Link href={clientPanelHref(item.leadId)} className="flex items-center gap-3 px-3 py-3 active:bg-muted">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold">{item.name}</p>
                  <p className="truncate text-xs text-muted-foreground">
                    {item.hasJourney ? item.stageName ?? "Sem etapa" : `Sem ${title.toLowerCase()}`}
                    {item.hasJourney && (item.pendingCount === 0 ? " · nada pendente" : ` · faltam ${item.pendingCount}`)}
                    {item.nextAppointmentAt && ` · ${isToday ? "hoje" : dayjs(item.nextAppointmentAt).format("DD/MM")} ${dayjs(item.nextAppointmentAt).format("HH:mm")}`}
                  </p>
                </div>
                {item.overdueCount > 0 && (
                  <span className="shrink-0 rounded-full bg-destructive/15 px-2 py-0.5 text-[11px] font-semibold text-destructive">
                    {item.overdueCount} vencido{item.overdueCount > 1 ? "s" : ""}
                  </span>
                )}
                <ChevronRightIcon className="size-4 shrink-0 text-muted-foreground" />
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
