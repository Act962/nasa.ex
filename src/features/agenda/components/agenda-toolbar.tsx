"use client";

import { useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { useIsMobileOrTablet } from "@/hooks/use-mobile";
import dayjs, { type Dayjs } from "dayjs";
import { ArrowLeft, ChevronLeft, ChevronRight, ListFilter, ListRestartIcon, Plus, Search, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { AgendaMessagesButton } from "./appointment-messages";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import {
  APPOINTMENT_STATUSES,
  APPOINTMENT_STATUS_META,
  type AppointmentStatusKey,
} from "../lib/appointment-status";

// Barra de cima e resumo da Agenda (spec 0184, RF-1, RF-7, RF-9, RF-10).

export const AGENDA_HEADER_ACTIONS_ID = "agenda-header-actions";
const subscribeNever = () => () => {};

export type AgendaView = "day" | "week" | "month";
export type MeetingTypeFilter = "ALL" | "ONLINE" | "IN_PERSON";

const VIEW_OPTIONS: { value: AgendaView; label: string }[] = [
  { value: "day", label: "Dia" },
  { value: "week", label: "Semana" },
  { value: "month", label: "Mês" },
];

const MEETING_TYPE_OPTIONS: { value: MeetingTypeFilter; label: string }[] = [
  { value: "ALL", label: "Todos" },
  { value: "ONLINE", label: "Online" },
  { value: "IN_PERSON", label: "Presencial" },
];

export function formatPeriodLabel(view: AgendaView, date: Dayjs): string {
  if (view === "day") {
    const label = date.format("dddd, D [de] MMMM");
    return label.charAt(0).toUpperCase() + label.slice(1);
  }
  if (view === "week") {
    const weekStart = date.subtract(date.day(), "day");
    const weekEnd = weekStart.add(6, "day");
    return weekStart.isSame(weekEnd, "month")
      ? `${weekStart.date()} – ${weekEnd.format("D [de] MMMM")}`
      : `${weekStart.format("D [de] MMM")} – ${weekEnd.format("D [de] MMM")}`;
  }
  const label = date.format("MMMM [de] YYYY");
  return label.charAt(0).toUpperCase() + label.slice(1);
}

interface AgendaToolbarProps {
  view: AgendaView;
  onViewChange: (view: AgendaView) => void;
  date: Dayjs;
  onDateChange: (date: Dayjs) => void;
  search: string;
  onSearchChange: (search: string) => void;
  meetingType: MeetingTypeFilter;
  onMeetingTypeChange: (meetingType: MeetingTypeFilter) => void;
  onlyMine: boolean;
  onOnlyMineChange: (onlyMine: boolean) => void;
  /** Só no celular: a lateral não aparece, as agendas vão para os filtros. */
  mobileAgendaFilter: React.ReactNode;
  /** Especialidade, procedimento, sala, visão por profissional ou por sala e "Configurar salas". */
  extraFilters?: React.ReactNode;
  extraFilterCount?: number;
  onOpenReschedule: () => void;
  onCreate: () => void;
}

export function AgendaToolbar({
  view,
  onViewChange,
  date,
  onDateChange,
  search,
  onSearchChange,
  meetingType,
  onMeetingTypeChange,
  onlyMine,
  onOnlyMineChange,
  mobileAgendaFilter,
  extraFilters,
  extraFilterCount = 0,
  onOpenReschedule,
  onCreate,
}: AgendaToolbarProps) {
  const router = useRouter();
  const [isSearchOpen, setIsSearchOpen] = useState(search.length > 0);
  // Aberta direto pelo link (sem página anterior), o Voltar leva ao Início.
  const goBack = () => {
    if (window.history.length > 1) router.back();
    else router.push("/home");
  };
  const isCompactScreen = useIsMobileOrTablet();
  // No computador, Dia/Semana/Mês e os botões sobem para a barra de cima da página.
  const headerTarget = useSyncExternalStore(
    subscribeNever,
    () => document.getElementById(AGENDA_HEADER_ACTIONS_ID),
    () => null,
  );
  const step = view === "day" ? "day" : view === "week" ? "week" : "month";
  const activeFilterCount = (meetingType !== "ALL" ? 1 : 0) + (onlyMine ? 1 : 0) + extraFilterCount;

  const viewTabs = (
    <div role="tablist" aria-label="Visão" className="flex items-center rounded-full border bg-card/40 p-0.5 max-sm:order-last">
      {VIEW_OPTIONS.map((option) => (
        <button
          key={option.value}
          type="button"
          role="tab"
          aria-selected={view === option.value}
          onClick={() => onViewChange(option.value)}
          className={cn(
            "rounded-full px-3 py-1.5 text-xs font-medium transition sm:text-sm",
            view === option.value ? "bg-foreground text-background" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  );

  const actionButtons = (
    <>
      <div className="flex items-center gap-2 max-sm:ml-auto max-sm:gap-1.5">
      {isSearchOpen ? (
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            autoFocus
            value={search}
            onChange={(event) => onSearchChange(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                onSearchChange("");
                setIsSearchOpen(false);
              }
            }}
            placeholder="Lead, telefone ou e-mail"
            className="h-9 w-52 rounded-full pl-9 pr-8 max-sm:w-36"
          />
          <button
            type="button"
            aria-label="Fechar busca"
            onClick={() => {
              onSearchChange("");
              setIsSearchOpen(false);
            }}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
          >
            <X className="size-3.5" />
          </button>
        </div>
      ) : (
        <Button variant="outline" size="icon" className="size-9 rounded-full max-sm:size-8" onClick={() => setIsSearchOpen(true)} aria-label="Buscar">
          <Search className="size-4" />
        </Button>
      )}

      <Popover>
        <PopoverTrigger asChild>
          <Button variant="outline" size="sm" className="h-9 gap-1.5 rounded-full max-sm:h-8 max-sm:min-w-8 max-sm:px-2">
            <ListFilter className="size-4" />
            <span className="max-sm:hidden">Filtros</span>
            <FilterCountBadge count={activeFilterCount} />
          </Button>
        </PopoverTrigger>
        <PopoverContent align="end" className="w-80 space-y-4 p-4">
          <div className="lg:hidden">{mobileAgendaFilter}</div>
          {extraFilters && (
            <div>
              <p className="mb-2 text-xs font-medium text-muted-foreground">Procedimentos e salas</p>
              {extraFilters}
            </div>
          )}
          <div>
            <p className="mb-2 text-xs font-medium text-muted-foreground">Tipo</p>
            <div className="flex flex-wrap gap-1.5">
              {MEETING_TYPE_OPTIONS.map((option) => (
                <FilterChip key={option.value} isActive={meetingType === option.value} onClick={() => onMeetingTypeChange(option.value)}>
                  {option.label}
                </FilterChip>
              ))}
            </div>
          </div>
          <div>
            <p className="mb-2 text-xs font-medium text-muted-foreground">Agendas</p>
            <div className="flex flex-wrap gap-1.5">
              <FilterChip isActive={!onlyMine} onClick={() => onOnlyMineChange(false)}>
                Todas
              </FilterChip>
              <FilterChip isActive={onlyMine} onClick={() => onOnlyMineChange(true)}>
                Só as minhas
              </FilterChip>
            </div>
          </div>
        </PopoverContent>
      </Popover>

      <AgendaMessagesButton />

      <Button variant="outline" className="h-9 gap-1.5 rounded-full max-sm:size-8 max-sm:p-0" onClick={onOpenReschedule} aria-label="A reagendar">
        <ListRestartIcon className="size-4" />
        <span className="max-sm:hidden">A reagendar</span>
      </Button>

      <Button className="h-9 gap-1.5 rounded-full max-sm:size-8 max-sm:p-0" onClick={onCreate} aria-label="Novo agendamento">
        <Plus className="size-4" />
        <span className="max-sm:hidden">Novo agendamento</span>
      </Button>
      </div>
    </>
  );

  return (
    <div className="flex flex-wrap items-center gap-2 max-sm:gap-x-1.5">
      <Button variant="ghost" size="icon" className="-ml-2 size-8 rounded-full" onClick={goBack} aria-label="Voltar">
        <ArrowLeft className="size-5" />
      </Button>
      <h1 className="mr-1 text-lg font-semibold max-sm:sr-only md:text-xl">Agenda</h1>

      <div className="flex items-center rounded-full border bg-card/40 p-0.5">
        <Button variant="ghost" size="icon" className="size-8 rounded-full" onClick={() => onDateChange(date.subtract(1, step))} aria-label="Anterior">
          <ChevronLeft className="size-4" />
        </Button>
        <Button variant="ghost" size="sm" className="h-8 rounded-full px-3 max-sm:px-2" onClick={() => onDateChange(dayjs())}>
          Hoje
        </Button>
        <Button variant="ghost" size="icon" className="size-8 rounded-full" onClick={() => onDateChange(date.add(1, step))} aria-label="Próximo">
          <ChevronRight className="size-4" />
        </Button>
      </div>

      {viewTabs}

      <div className="flex-1 max-sm:hidden" />

      {headerTarget && !isCompactScreen ? createPortal(<div className="flex items-center gap-2">{actionButtons}</div>, headerTarget) : actionButtons}
    </div>
  );
}

const MONTH_NAMES = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];

export function MonthYearPicker({ date, onDateChange }: { date: Dayjs; onDateChange: (date: Dayjs) => void }) {
  const currentYear = dayjs().year();
  const years = Array.from({ length: 11 }, (_, index) => currentYear - 5 + index);
  if (!years.includes(date.year())) years.push(date.year());
  years.sort((first, second) => first - second);
  const goTo = (year: number, month: number) => onDateChange(dayjs().year(year).month(month).date(1));
  return (
    <div className="flex items-center gap-1.5 max-sm:hidden" aria-label="Escolher mês e ano">
      <Select value={String(date.month())} onValueChange={(month) => goTo(date.year(), Number(month))}>
        <SelectTrigger size="sm" className="h-9 w-[8.5rem] rounded-full text-sm font-semibold" aria-label="Mês">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {MONTH_NAMES.map((name, monthIndex) => (
            <SelectItem key={name} value={String(monthIndex)}>
              {name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Select value={String(date.year())} onValueChange={(year) => goTo(Number(year), date.month())}>
        <SelectTrigger size="sm" className="h-9 w-[6.5rem] rounded-full text-sm font-semibold" aria-label="Ano">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {years.map((year) => (
            <SelectItem key={year} value={String(year)}>
              {year}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

function FilterCountBadge({ count, className }: { count: number; className?: string }) {
  if (count === 0) return null;
  return (
    <span className={cn("rounded-full bg-foreground px-1.5 text-[10px] font-semibold text-background", className)}>{count}</span>
  );
}

export function FilterChip({
  isActive,
  onClick,
  children,
}: {
  isActive: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={isActive}
      className={cn(
        "flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs transition",
        isActive ? "border-foreground/40 bg-muted text-foreground" : "text-muted-foreground hover:text-foreground",
      )}
    >
      {children}
    </button>
  );
}

interface AgendaSummaryProps {
  view: AgendaView;
  total: number;
  counts: Record<AppointmentStatusKey, number>;
  statusFilter: AppointmentStatusKey | null;
  onStatusFilterChange: (status: AppointmentStatusKey | null) => void;
  isFetching: boolean;
}

const PERIOD_WORD: Record<AgendaView, string> = { day: "no dia", week: "na semana", month: "no mês" };

export function AgendaSummary({ view, total, counts, statusFilter, onStatusFilterChange, isFetching }: AgendaSummaryProps) {
  return (
    <div className={cn("flex gap-2 overflow-x-auto pb-0.5 transition-opacity", isFetching && "opacity-70")}>
      <SummaryItem isActive={statusFilter === null} onClick={() => onStatusFilterChange(null)}>
        <b className="text-sm text-foreground tabular-nums">{total}</b>
        {total === 1 ? "agendamento" : "agendamentos"} {PERIOD_WORD[view]}
      </SummaryItem>
      {APPOINTMENT_STATUSES.map((status) => {
        const meta = APPOINTMENT_STATUS_META[status];
        const isActive = statusFilter === status;
        return (
          <SummaryItem
            key={status}
            isActive={isActive}
            onClick={() => onStatusFilterChange(isActive ? null : status)}
          >
            <span className={cn("size-2 rounded-full", meta.dotClass)} />
            <b className="text-sm text-foreground tabular-nums">{counts[status]}</b>
            {meta.summaryLabel}
          </SummaryItem>
        );
      })}
    </div>
  );
}

function SummaryItem({ isActive, onClick, children }: { isActive: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={isActive}
      className={cn(
        "flex shrink-0 items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs text-muted-foreground transition hover:border-foreground/30",
        isActive && "border-foreground/50 bg-muted/60 text-foreground",
      )}
    >
      {children}
    </button>
  );
}
