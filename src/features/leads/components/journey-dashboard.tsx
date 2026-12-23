"use client";

import { useState } from "react";
import Link from "next/link";
import { CheckIcon, ChevronDownIcon, XIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { useJourneyDashboard, type JourneyDashboardFilterState } from "../hooks/use-lead-client-panel";

// Visão geral do acompanhamento (spec 0193, RF-15): por etapa, clientes nela e itens feitos, abertos e vencidos.

const EMPTY_FILTERS: JourneyDashboardFilterState = { from: "", to: "", tagIds: [], userIds: [] };

function MultiPick({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: { id: string; name: string; color?: string | null }[];
  value: string[];
  onChange: (value: string[]) => void;
}) {
  const selected = new Set(value);
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="outline" size="sm" className="rounded-full" disabled={options.length === 0}>
          {label}
          {value.length > 0 && <span className="rounded-full bg-primary px-1.5 text-[10px] text-primary-foreground">{value.length}</span>}
          <ChevronDownIcon className="size-3.5" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="max-h-72 w-60 overflow-y-auto p-1">
        {options.map((option) => (
          <button
            key={option.id}
            type="button"
            onClick={() => onChange(selected.has(option.id) ? value.filter((id) => id !== option.id) : [...value, option.id])}
            className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-muted"
          >
            <span className="flex size-4 shrink-0 items-center justify-center rounded border">
              {selected.has(option.id) && <CheckIcon className="size-3" />}
            </span>
            {option.color && <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: option.color }} />}
            <span className="truncate">{option.name}</span>
          </button>
        ))}
      </PopoverContent>
    </Popover>
  );
}

function StageBar({ done, open, overdue }: { done: number; open: number; overdue: number }) {
  const total = done + open;
  if (total === 0) return <div className="h-1.5 rounded-full bg-muted" />;
  return (
    <div className="flex h-1.5 overflow-hidden rounded-full bg-muted">
      <div className="bg-success" style={{ width: `${(done / total) * 100}%` }} />
      <div className="bg-destructive" style={{ width: `${(overdue / total) * 100}%` }} />
    </div>
  );
}

export function JourneyDashboard() {
  const [filters, setFilters] = useState<JourneyDashboardFilterState>(EMPTY_FILTERS);
  const { dashboard, isLoading, isFetching } = useJourneyDashboard(filters);
  const hasFilters = !!(filters.from || filters.to || filters.tagIds.length || filters.userIds.length);

  if (isLoading) return <p className="text-sm text-muted-foreground">Carregando o resumo…</p>;
  if (!dashboard || dashboard.boards.length === 0) return null;

  return (
    <section className={cn("space-y-3", isFetching && "opacity-70")}>
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1">
          <Input type="date" value={filters.from} onChange={(event) => setFilters({ ...filters, from: event.target.value })} className="h-8 w-36" aria-label="Prazo a partir de" />
          <span className="text-xs text-muted-foreground">até</span>
          <Input type="date" value={filters.to} onChange={(event) => setFilters({ ...filters, to: event.target.value })} className="h-8 w-36" aria-label="Prazo até" />
        </div>
        <MultiPick label="Etiquetas" options={dashboard.tags} value={filters.tagIds} onChange={(tagIds) => setFilters({ ...filters, tagIds })} />
        <MultiPick label="Pessoas" options={dashboard.people} value={filters.userIds} onChange={(userIds) => setFilters({ ...filters, userIds })} />
        {hasFilters && (
          <Button variant="ghost" size="sm" className="rounded-full text-muted-foreground" onClick={() => setFilters(EMPTY_FILTERS)}>
            <XIcon className="size-3.5" />
            Limpar
          </Button>
        )}
      </div>
      {(filters.from || filters.to) && <p className="text-xs text-muted-foreground">O período filtra pelo prazo dos itens.</p>}

      {dashboard.boards.map((board) => {
        const totals = board.stages.reduce(
          (sum, stage) => ({ done: sum.done + stage.done, open: sum.open + stage.open, overdue: sum.overdue + stage.overdue }),
          { done: 0, open: 0, overdue: 0 },
        );
        return (
          <div key={board.id} className="space-y-2 rounded-xl border p-3">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <Link href={`/workspaces/${board.id}`} className="text-sm font-semibold hover:underline">
                {board.name}
              </Link>
              <p className="text-xs text-muted-foreground">
                {board.clients} cliente{board.clients === 1 ? "" : "s"} · {totals.done} feitos · {totals.open} abertos
                {totals.overdue > 0 && <span className="text-destructive"> · {totals.overdue} vencidos</span>}
              </p>
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              {board.stages.map((stage) => (
                <Link key={stage.id} href={`/workspaces/${board.id}`} className="space-y-1.5 rounded-lg border p-2.5 transition hover:bg-muted/50">
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex min-w-0 items-center gap-1.5 text-sm font-medium">
                      <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: stage.color ?? "#64748b" }} />
                      <span className="truncate">{stage.name}</span>
                    </span>
                    <span className="shrink-0 text-xs text-muted-foreground">
                      {stage.clients} cliente{stage.clients === 1 ? "" : "s"}
                    </span>
                  </div>
                  <StageBar done={stage.done} open={stage.open} overdue={stage.overdue} />
                  <p className="text-[11px] text-muted-foreground">
                    {stage.done} feitos · {stage.open} abertos
                    {stage.overdue > 0 && <span className="text-destructive"> · {stage.overdue} vencidos</span>}
                  </p>
                </Link>
              ))}
            </div>
          </div>
        );
      })}
      {dashboard.isTruncated && <p className="text-xs text-muted-foreground">Mostrando os 3.000 acompanhamentos mais recentes.</p>}
    </section>
  );
}
