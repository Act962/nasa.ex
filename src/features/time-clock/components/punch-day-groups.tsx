"use client";

import { CalendarX2 } from "lucide-react";
import { PunchChip, type PunchChipData } from "./punch-chip";

// Marcações agrupadas por dia, do mais recente para o mais antigo (RF-5).

export interface DayGroupPunch extends PunchChipData {
  dateKey: string;
}

function formatDateKey(dateKey: string): string {
  const [year, month, day] = dateKey.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day)).toLocaleDateString("pt-BR", {
    timeZone: "UTC",
    weekday: "short",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

export function PunchDayGroups<TPunch extends DayGroupPunch>({
  punches,
  onPunchClick,
}: {
  punches: TPunch[];
  onPunchClick?: (punch: TPunch) => void;
}) {
  if (punches.length === 0) {
    return (
      <div className="flex flex-col items-center gap-2 rounded-[22px] border border-dashed p-8 text-center text-sm text-muted-foreground">
        <span className="grid size-10 place-items-center rounded-full bg-muted">
          <CalendarX2 className="size-5" />
        </span>
        Nenhuma marcação neste período.
      </div>
    );
  }

  const punchesByDay = new Map<string, TPunch[]>();
  for (const punch of punches) {
    const dayPunches = punchesByDay.get(punch.dateKey) ?? [];
    dayPunches.push(punch);
    punchesByDay.set(punch.dateKey, dayPunches);
  }
  const sortedDays = [...punchesByDay.entries()].sort(([firstKey], [secondKey]) => secondKey.localeCompare(firstKey));

  return (
    <div className="flex flex-col gap-4">
      {sortedDays.map(([dateKey, dayPunches]) => {
        const validCount = dayPunches.filter((punch) => !punch.isVoided).length;
        return (
          <div key={dateKey} className="flex flex-col gap-2">
            <p className="flex items-center gap-2 text-sm font-semibold capitalize">
              {formatDateKey(dateKey)}
              {validCount % 2 === 1 && (
                <span className="rounded-full bg-warning/15 px-2 py-0.5 text-[11px] font-semibold normal-case text-warning">
                  falta marcação
                </span>
              )}
            </p>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {dayPunches.map((punch) => (
                <PunchChip key={punch.id} punch={punch} onClick={onPunchClick ? () => onPunchClick(punch) : undefined} />
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}
