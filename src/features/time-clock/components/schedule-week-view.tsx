"use client";

import { AlertTriangle } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { cn } from "@/lib/utils";
import { shiftWorkMinutes, type ScheduleShift } from "../lib/schedule";
import { addDaysToDateKey, formatDurationMinutes, formatMinutesAsClock } from "../lib/zoned-time";
import { coversDayPart, groupByCargo, initialsOf, SHIFT_TONE_CLASSES, SHIFT_TONE_LABELS, shiftToneOf } from "./schedule-format";
import type { ScheduleMember } from "./schedule-panel";

// Visão Semana da Escala (spec 0196, RF-13): uma linha por pessoa, a cor mostra o turno e a última linha conta quem está na loja.

const WEEKDAY_HEADERS = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];
const LOW_COVERAGE_TEAM_SIZE = 3;
const LOW_COVERAGE_PEOPLE = 2;

interface ScheduleWeekViewProps {
  weekStartKey: string;
  members: ScheduleMember[];
  isGrouped: boolean;
  holidays: Set<string>;
  onOpenDay: (member: ScheduleMember, dateKey: string, shift: ScheduleShift | undefined) => void;
  onOpenMember: (member: ScheduleMember) => void;
}

export function ScheduleWeekView({ weekStartKey, members, isGrouped, holidays, onOpenDay, onOpenMember }: ScheduleWeekViewProps) {
  const weekDateKeys = Array.from({ length: 7 }, (_, offset) => addDaysToDateKey(weekStartKey, offset));
  const rows = members.map((member) => {
    const shiftByDate = new Map(member.shifts.map((shift) => [shift.dateKey, shift]));
    const warningDates = new Set(member.warnings.map((warning) => warning.dateKey));
    const weekMinutes = weekDateKeys.reduce((sum, dateKey) => sum + (shiftByDate.get(dateKey) ? shiftWorkMinutes(shiftByDate.get(dateKey)!) : 0), 0);
    return { member, shiftByDate, warningDates, weekMinutes };
  });
  const shouldFlagLowCoverage = members.length >= LOW_COVERAGE_TEAM_SIZE;

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
        {(Object.keys(SHIFT_TONE_LABELS) as (keyof typeof SHIFT_TONE_LABELS)[]).map((tone) => (
          <span key={tone} className="flex items-center gap-1.5">
            <span className={cn("inline-block size-3 rounded", SHIFT_TONE_CLASSES[tone])} /> {SHIFT_TONE_LABELS[tone]}
          </span>
        ))}
        <span className="flex items-center gap-1.5">
          <AlertTriangle className="size-3.5 text-warning" /> Aviso da CLT
        </span>
      </div>

      <div className="overflow-x-auto rounded-[20px] border bg-card">
        <table className="w-full min-w-[720px] border-separate border-spacing-1 text-xs">
          <thead>
            <tr>
              <th className="sticky left-0 z-10 w-44 bg-card" />
              {weekDateKeys.map((dateKey, index) => (
                <th key={dateKey} className="py-1 font-medium text-muted-foreground">
                  {WEEKDAY_HEADERS[index]} {Number(dateKey.slice(8))}
                  {holidays.has(dateKey) && <span className="ml-1 rounded-full bg-info/15 px-1.5 text-[10px] text-info">Feriado</span>}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {(isGrouped ? groupByCargo(rows.map((row) => ({ ...row, cargo: row.member.cargo, name: row.member.name }))) : [{ cargo: "", members: rows }]).flatMap((group) => [
              ...(group.cargo
                ? [
                    <tr key={`cargo-${group.cargo}`}>
                      <td colSpan={8} className="sticky left-0 bg-card px-1 pt-3 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                        {group.cargo} · {group.members.length}
                      </td>
                    </tr>,
                  ]
                : []),
              ...group.members.map(({ member, shiftByDate, warningDates, weekMinutes }) => (
              <tr key={member.memberId}>
                <td className="sticky left-0 z-10 bg-card pr-2">
                  <button type="button" onClick={() => onOpenMember(member)} className="flex w-full items-center gap-2 rounded-xl p-1 text-left hover:bg-muted/50">
                    <Avatar className="size-8">
                      {member.image && <AvatarImage src={member.image} alt={member.name} />}
                      <AvatarFallback className="text-[11px]">{initialsOf(member.name)}</AvatarFallback>
                    </Avatar>
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-semibold">{member.name}</span>
                      <span className="block truncate text-[11px] text-muted-foreground">
                        {[member.cargo, weekMinutes > 0 ? formatDurationMinutes(weekMinutes) : null].filter(Boolean).join(" · ")}
                      </span>
                    </span>
                  </button>
                </td>
                {weekDateKeys.map((dateKey) => {
                  const shift = shiftByDate.get(dateKey);
                  const tone = shiftToneOf(shift);
                  return (
                    <td key={dateKey}>
                      <button
                        type="button"
                        onClick={() => onOpenDay(member, dateKey, shift)}
                        className={cn(
                          "relative flex h-11 w-full flex-col items-center justify-center rounded-lg leading-tight transition hover:ring-1 hover:ring-primary/50",
                          SHIFT_TONE_CLASSES[tone],
                        )}
                      >
                        {warningDates.has(dateKey) && <AlertTriangle className="absolute right-1 top-1 size-3 text-warning" aria-label="Aviso da lei" />}
                        <ShiftCellText shift={shift} />
                      </button>
                    </td>
                  );
                })}
              </tr>
              )),
            ])}
          </tbody>
          <tfoot>
            <tr>
              <td className="sticky left-0 z-10 bg-card px-1 pt-1 text-[11px] text-muted-foreground">
                Na loja
                <br />
                manhã · noite
              </td>
              {weekDateKeys.map((dateKey) => {
                const morning = rows.filter((row) => coversDayPart(row.shiftByDate.get(dateKey), "morning")).length;
                const night = rows.filter((row) => coversDayPart(row.shiftByDate.get(dateKey), "night")).length;
                const hasAnyShift = rows.some((row) => row.shiftByDate.get(dateKey)?.kind === "WORK");
                // Zero num período é a loja fechada nele (domingo de shopping abre às 14h); o alerta é para quem fica sozinho.
                const isLow = shouldFlagLowCoverage && [morning, night].some((count) => count > 0 && count < LOW_COVERAGE_PEOPLE);
                return (
                  <td key={dateKey} className={cn("pt-1 text-center text-xs", isLow ? "font-semibold text-warning" : "text-muted-foreground")}>
                    {hasAnyShift ? `${morning} · ${night}` : "—"}
                  </td>
                );
              })}
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}

function ShiftCellText({ shift }: { shift: ScheduleShift | undefined }) {
  if (!shift) return <span className="text-[11px]">Jornada fixa</span>;
  if (shift.kind === "VACATION") return <span>Férias</span>;
  if (shift.kind === "OFF" || shift.startMinute == null || shift.endMinute == null) return <span>Folga</span>;
  return (
    <>
      <span className="font-medium">{formatMinutesAsClock(shift.startMinute)}</span>
      <span>{formatMinutesAsClock(shift.endMinute)}</span>
    </>
  );
}

