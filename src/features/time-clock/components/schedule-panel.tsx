"use client";

import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Info, Palmtree, Search, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { GUIDE_ANCHORS } from "@/features/astro-guides/lib/anchors";
import { cn } from "@/lib/utils";
import { useTimeClockSchedule } from "../hooks/use-time-clock-schedule";
import { LAW_NOTICE, mondayOfDateKey, type ScheduleShift } from "../lib/schedule";
import { addDaysToDateKey, formatMonthLabel, shiftMonthKey, weekdayOfDateKey } from "../lib/zoned-time";
import { GenerateMonthSheet } from "./generate-month-sheet";
import { MarkVacationSheet } from "./mark-vacation-sheet";
import { MemberHistorySheet } from "./member-history-sheet";
import { cargoLabelOf, groupByCargo, LARGE_TEAM_SIZE, normalizeSearch } from "./schedule-format";
import { ScheduleMonthView, type DayEntry } from "./schedule-month-view";
import { ScheduleWeekView } from "./schedule-week-view";
import { ShiftEditSheet, type ShiftTarget } from "./shift-edit-sheet";

// Aba Escala (spec 0196, RF-1 a RF-8 e RF-13): semana da equipe ou calendário do mês, com o turno ou a folga de cada pessoa.

export type ScheduleMember = NonNullable<ReturnType<typeof useTimeClockSchedule>["data"]>["members"][number];

const ALL_CARGOS = "all";


type ScheduleView = "week" | "month";

function firstWeekOfMonth(monthKey: string, todayKey: string): string {
  return mondayOfDateKey(todayKey.startsWith(monthKey) ? todayKey : `${monthKey}-01`);
}

const WEEK_LABEL_FORMAT = new Intl.DateTimeFormat("pt-BR", { day: "numeric", month: "short", timeZone: "UTC" });

function formatWeekLabel(weekStartKey: string): string {
  const toLabel = (dateKey: string) => WEEK_LABEL_FORMAT.format(new Date(`${dateKey}T12:00:00Z`));
  return `${toLabel(weekStartKey)} a ${toLabel(addDaysToDateKey(weekStartKey, 6))}`;
}

export function SchedulePanel({ currentMonthKey, todayKey }: { currentMonthKey: string; todayKey: string }) {
  const [view, setView] = useState<ScheduleView | null>(null);
  const [monthKeyState, setMonthKeyState] = useState(currentMonthKey);
  const [weekStartKey, setWeekStartKey] = useState(() => firstWeekOfMonth(currentMonthKey, todayKey));
  const [historyMember, setHistoryMember] = useState<{ id: string; name: string } | null>(null);
  const [search, setSearch] = useState("");
  const [cargoFilter, setCargoFilter] = useState<string>(ALL_CARGOS);
  const [isGenerateOpen, setIsGenerateOpen] = useState(false);
  const [isVacationOpen, setIsVacationOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<ShiftTarget | null>(null);
  const weekMonthKey = addDaysToDateKey(weekStartKey, 3).slice(0, 7);
  // Antes de escolher a visão, o mês atual já cobre a semana inicial (o servidor manda semanas inteiras).
  const { data, isLoading } = useTimeClockSchedule(view === "week" ? weekMonthKey : monthKeyState);

  const members = useMemo(() => data?.members ?? [], [data]);
  const activeView: ScheduleView = view ?? (members.length > 1 ? "week" : "month");
  const monthKey = activeView === "month" ? monthKeyState : weekMonthKey;
  const cargoOptions = useMemo(() => groupByCargo(members).map((group) => group.cargo), [members]);
  const visibleMembers = useMemo(() => {
    const searchTerm = normalizeSearch(search);
    return members.filter(
      (member) =>
        (cargoFilter === ALL_CARGOS || cargoLabelOf(member) === cargoFilter) && (!searchTerm || normalizeSearch(member.name).includes(searchTerm)),
    );
  }, [members, search, cargoFilter]);
  const holidays = useMemo(() => new Set(data?.holidays ?? []), [data]);

  const entriesByDate = useMemo(() => {
    const entries = new Map<string, DayEntry[]>();
    if (!data) return entries;
    for (const member of visibleMembers) {
      const shiftByDate = new Map(member.shifts.map((shift) => [shift.dateKey, shift]));
      const warningDates = new Set(member.warnings.map((warning) => warning.dateKey));
      for (let dateKey = data.fromDateKey; dateKey <= data.toDateKey; dateKey = addDaysToDateKey(dateKey, 1)) {
        const dayEntries = entries.get(dateKey) ?? [];
        dayEntries.push({
          member,
          shift: shiftByDate.get(dateKey),
          hasWarning: warningDates.has(dateKey),
          fixedMinutes: member.weeklyMinutes[weekdayOfDateKey(dateKey)] ?? 0,
        });
        entries.set(dateKey, dayEntries);
      }
    }
    return entries;
  }, [data, visibleMembers]);

  const gridDateKeys = useMemo(() => {
    if (!data) return [];
    const keys: string[] = [];
    const gridEnd = addDaysToDateKey(mondayOfDateKey(data.toDateKey), 6);
    for (let dateKey = mondayOfDateKey(data.fromDateKey); dateKey <= gridEnd; dateKey = addDaysToDateKey(dateKey, 1)) keys.push(dateKey);
    return keys;
  }, [data]);

  const warningCount = visibleMembers.reduce((sum, member) => sum + member.warnings.length, 0);

  const goToPeriod = (direction: -1 | 1) => {
    if (activeView === "week") {
      setView("week");
      setWeekStartKey(addDaysToDateKey(weekStartKey, direction * 7));
      return;
    }
    setView("month");
    setMonthKeyState(shiftMonthKey(monthKey, direction));
  };

  const switchView = (nextView: ScheduleView) => {
    if (nextView === activeView) return;
    if (nextView === "week") setWeekStartKey(firstWeekOfMonth(monthKey, todayKey));
    else setMonthKeyState(monthKey);
    setView(nextView);
  };

  const openEdit = (member: ScheduleMember, dateKey: string, shift: ScheduleShift | undefined) =>
    setEditTarget({ memberId: member.memberId, memberName: member.name, dateKey, shift, warnings: member.warnings.filter((warning) => warning.dateKey === dateKey) });

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-2">
          <Button
            size="icon"
            variant="outline"
            className="size-9 rounded-full"
            aria-label={activeView === "week" ? "Semana anterior" : "Mês anterior"}
            onClick={() => goToPeriod(-1)}
          >
            <ChevronLeft className="size-4" />
          </Button>
          <span className="min-w-36 text-center text-sm font-semibold capitalize">
            {activeView === "week" ? formatWeekLabel(weekStartKey) : formatMonthLabel(monthKey)}
          </span>
          <Button
            size="icon"
            variant="outline"
            className="size-9 rounded-full"
            aria-label={activeView === "week" ? "Próxima semana" : "Próximo mês"}
            onClick={() => goToPeriod(1)}
          >
            <ChevronRight className="size-4" />
          </Button>
        </div>
        <div className="flex rounded-full bg-muted p-1 text-xs">
          {(["week", "month"] as const).map((option) => (
            <button
              key={option}
              type="button"
              onClick={() => switchView(option)}
              className={cn("rounded-full px-3 py-1.5 font-medium transition", activeView === option ? "bg-background shadow-sm" : "text-muted-foreground")}
            >
              {option === "week" ? "Semana" : "Mês"}
            </button>
          ))}
        </div>
        <div className="relative w-full sm:w-52">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Buscar colaborador" className="h-9 rounded-full pl-9" />
        </div>
        {cargoOptions.length > 1 && (
          <Select value={cargoFilter} onValueChange={setCargoFilter}>
            <SelectTrigger className="h-9 w-full rounded-full sm:w-48">
              <SelectValue placeholder="Cargo" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL_CARGOS}>Todos os cargos</SelectItem>
              {cargoOptions.map((cargo) => (
                <SelectItem key={cargo} value={cargo}>
                  {cargo}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
        <Button
          variant="outline"
          className="w-full rounded-full sm:ml-auto sm:w-auto"
          onClick={() => setIsVacationOpen(true)}
          disabled={members.length === 0}
          data-guide={GUIDE_ANCHORS.timeClockMarkVacation.id}
        >
          <Palmtree className="size-4" /> Marcar férias
        </Button>
        <Button
          className="w-full rounded-full sm:w-auto"
          onClick={() => setIsGenerateOpen(true)}
          disabled={members.length === 0}
          data-guide={GUIDE_ANCHORS.timeClockGenerateSchedule.id}
        >
          <Sparkles className="size-4" /> Gerar mês 5x2
        </Button>
      </div>

      <p className="flex items-start gap-2 rounded-[16px] bg-muted/50 px-4 py-3 text-xs text-muted-foreground">
        <Info className="mt-0.5 size-4 shrink-0" />
        <span>
          {LAW_NOTICE} Dia sem escala usa a jornada fixa do colaborador.
          {warningCount > 0 && <b className="text-warning"> {warningCount} aviso(s) neste mês.</b>}
        </span>
      </p>

      {isLoading ? (
        <div className="grid h-60 place-items-center">
          <Spinner className="size-6" />
        </div>
      ) : members.length === 0 ? (
        <p className="rounded-[20px] border border-dashed p-8 text-center text-sm text-muted-foreground">
          Ninguém participa do ponto ainda. Ligue &quot;Participa do ponto&quot; na aba Equipe.
        </p>
      ) : (
        activeView === "week" ? (
          <ScheduleWeekView
            weekStartKey={weekStartKey}
            members={visibleMembers}
            isGrouped={visibleMembers.length > LARGE_TEAM_SIZE && cargoFilter === ALL_CARGOS}
            holidays={holidays}
            onOpenDay={openEdit}
            onOpenMember={(member) => setHistoryMember({ id: member.memberId, name: member.name })}
          />
        ) : (
          <ScheduleMonthView
            monthKey={monthKey}
            gridDateKeys={gridDateKeys}
            entriesByDate={entriesByDate}
            holidays={holidays}
            isSummary={visibleMembers.length > LARGE_TEAM_SIZE}
            showNames={visibleMembers.length > 1}
            onOpenEdit={openEdit}
          />
        )
      )}

      <GenerateMonthSheet open={isGenerateOpen} onOpenChange={setIsGenerateOpen} monthKey={monthKey} members={members} />
      <MarkVacationSheet open={isVacationOpen} onOpenChange={setIsVacationOpen} members={members} todayKey={todayKey} />
      <ShiftEditSheet target={editTarget} onOpenChange={(open) => !open && setEditTarget(null)} />
      <MemberHistorySheet
        member={historyMember}
        onOpenChange={(open) => !open && setHistoryMember(null)}
        onOpenMonth={(selectedMonthKey) => {
          setHistoryMember(null);
          setMonthKeyState(selectedMonthKey);
          setView("month");
        }}
      />
    </div>
  );
}
