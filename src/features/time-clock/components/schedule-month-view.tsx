"use client";

import { useState } from "react";
import { AlertTriangle } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { cn } from "@/lib/utils";
import type { ScheduleShift } from "../lib/schedule";
import { formatDurationMinutes, formatMinutesAsClock, weekdayOfDateKey } from "../lib/zoned-time";
import { describeShift, groupByCargo, initialsOf, SHIFT_TONE_CLASSES, shiftToneOf } from "./schedule-format";
import type { ScheduleMember } from "./schedule-panel";
import { TimeClockSheet } from "./time-clock-sheet";

// Visão Mês da Escala (spec 0196, RF-1 e RF-14): o turno de cada pessoa no dia ou, em equipe grande, o resumo do dia.

const WEEKDAY_HEADERS = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];
const DAY_LABEL_FORMAT = new Intl.DateTimeFormat("pt-BR", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });

export interface DayEntry {
  member: ScheduleMember;
  shift: ScheduleShift | undefined;
  hasWarning: boolean;
  fixedMinutes: number;
}

interface ScheduleMonthViewProps {
  monthKey: string;
  gridDateKeys: string[];
  entriesByDate: Map<string, DayEntry[]>;
  holidays: Set<string>;
  isSummary: boolean;
  showNames: boolean;
  onOpenEdit: (member: ScheduleMember, dateKey: string, shift: ScheduleShift | undefined) => void;
}

function summarizeDay(dayEntries: DayEntry[]) {
  return {
    working: dayEntries.filter((entry) => entry.shift?.kind === "WORK").length,
    off: dayEntries.filter((entry) => entry.shift?.kind === "OFF").length,
    vacation: dayEntries.filter((entry) => entry.shift?.kind === "VACATION").length,
    warnings: dayEntries.filter((entry) => entry.hasWarning).length,
  };
}

export function ScheduleMonthView({ monthKey, gridDateKeys, entriesByDate, holidays, isSummary, showNames, onOpenEdit }: ScheduleMonthViewProps) {
  const [openDateKey, setOpenDateKey] = useState<string | null>(null);
  const openDayEntries = openDateKey ? (entriesByDate.get(openDateKey) ?? []) : [];

  const renderDayContent = (dateKey: string, dayEntries: DayEntry[]) => {
    if (!isSummary) {
      return dayEntries.map((entry) => (
        <ShiftChip key={entry.member.memberId} entry={entry} showName={showNames} onClick={() => onOpenEdit(entry.member, dateKey, entry.shift)} />
      ));
    }
    const summary = summarizeDay(dayEntries);
    return (
      <button
        type="button"
        onClick={() => setOpenDateKey(dateKey)}
        className="flex w-full flex-col gap-0.5 rounded-lg bg-muted/40 px-2 py-1.5 text-left text-[11px] transition hover:ring-1 hover:ring-primary/50 max-lg:text-sm"
      >
        <span className="font-semibold text-foreground">{summary.working} trabalhando</span>
        <span className="text-muted-foreground">{summary.off} de folga</span>
        {summary.vacation > 0 && <span className="text-info">{summary.vacation} de férias</span>}
        {summary.warnings > 0 && (
          <span className="flex items-center gap-1 font-medium text-warning">
            <AlertTriangle className="size-3" /> {summary.warnings} aviso(s)
          </span>
        )}
      </button>
    );
  };

  return (
    <>
      <div className="hidden grid-cols-7 gap-1 lg:grid">
        {WEEKDAY_HEADERS.map((header) => (
          <div key={header} className="py-1 text-center text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
            {header}
          </div>
        ))}
        {gridDateKeys.map((dateKey) => {
          const isOutside = !dateKey.startsWith(monthKey);
          return (
            <div
              key={dateKey}
              className={cn("flex min-h-28 flex-col gap-1 rounded-[12px] p-1.5", isOutside ? "bg-muted/30 opacity-50" : "bg-card/60 ring-1 ring-border/60")}
            >
              <DayHeader dateKey={dateKey} isHoliday={holidays.has(dateKey)} />
              {!isOutside && renderDayContent(dateKey, entriesByDate.get(dateKey) ?? [])}
            </div>
          );
        })}
      </div>

      <div className="flex flex-col gap-2 lg:hidden">
        {[...entriesByDate.entries()]
          .filter(([dateKey]) => dateKey.startsWith(monthKey))
          .map(([dateKey, dayEntries]) => (
            <div key={dateKey} className="rounded-[18px] border bg-card p-3">
              <p className="mb-2 flex items-center gap-2 text-sm font-semibold capitalize">
                {WEEKDAY_HEADERS[(weekdayOfDateKey(dateKey) + 6) % 7]}, {Number(dateKey.slice(8))}
                {holidays.has(dateKey) && <span className="rounded-full bg-info/15 px-2 text-[11px] text-info normal-case">Feriado</span>}
              </p>
              <div className="flex flex-col gap-1.5">{renderDayContent(dateKey, dayEntries)}</div>
            </div>
          ))}
      </div>

      <TimeClockSheet
        open={!!openDateKey}
        onOpenChange={(open) => !open && setOpenDateKey(null)}
        title={openDateKey ? DAY_LABEL_FORMAT.format(new Date(`${openDateKey}T12:00:00Z`)) : "Dia"}
        description="Toque numa pessoa para trocar o turno ou dar folga."
      >
        <div className="flex flex-col gap-4">
          {groupByCargo(openDayEntries.map((entry) => ({ ...entry, cargo: entry.member.cargo, name: entry.member.name }))).map((group) => (
            <div key={group.cargo} className="flex flex-col gap-1.5">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                {group.cargo} · {group.members.length}
              </p>
              {group.members.map((entry) => (
                <ShiftChip
                  key={entry.member.memberId}
                  entry={entry}
                  showName
                  onClick={() => {
                    setOpenDateKey(null);
                    onOpenEdit(entry.member, openDateKey ?? "", entry.shift);
                  }}
                />
              ))}
            </div>
          ))}
        </div>
      </TimeClockSheet>
    </>
  );
}

function DayHeader({ dateKey, isHoliday }: { dateKey: string; isHoliday: boolean }) {
  return (
    <div className="flex items-center justify-between px-0.5 text-xs font-semibold">
      <span>{Number(dateKey.slice(8))}</span>
      {isHoliday && <span className="rounded-full bg-info/15 px-1.5 text-[10px] text-info">Feriado</span>}
    </div>
  );
}

function ShiftChip({ entry, showName, onClick }: { entry: DayEntry; showName: boolean; onClick: () => void }) {
  const shift = entry.shift;
  const workLabel =
    shift?.kind === "WORK" && shift.startMinute != null && shift.endMinute != null
      ? showName
        ? `${formatMinutesAsClock(shift.startMinute)}–${formatMinutesAsClock(shift.endMinute)}`
        : describeShift(shift)
      : null;
  const label = workLabel ?? (shift ? describeShift(shift) : entry.fixedMinutes > 0 ? `Jornada fixa · ${formatDurationMinutes(entry.fixedMinutes)}` : "Sem jornada");
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "flex w-full items-center gap-1.5 rounded-lg px-1.5 py-1 text-left text-[11px] transition hover:ring-1 hover:ring-primary/50 max-lg:min-h-10 max-lg:text-sm",
        SHIFT_TONE_CLASSES[shiftToneOf(shift)],
      )}
    >
      {showName && (
        <Avatar className="size-4 shrink-0 max-lg:size-6">
          {entry.member.image && <AvatarImage src={entry.member.image} alt="" />}
          <AvatarFallback className="text-[8px]">{initialsOf(entry.member.name)}</AvatarFallback>
        </Avatar>
      )}
      {showName && <span className="shrink-0 font-semibold">{entry.member.name.split(" ")[0]}</span>}
      <span className="truncate">{label}</span>
      {entry.hasWarning && <AlertTriangle className="ml-auto size-3.5 shrink-0 text-warning" aria-label="Aviso da lei" />}
    </button>
  );
}
