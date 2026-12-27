"use client";

import { CalendarDays } from "lucide-react";
import { cn } from "@/lib/utils";
import { useMySchedule } from "../hooks/use-time-clock-schedule";
import { weekdayOfDateKey } from "../lib/zoned-time";
import { describeShift, WEEKDAY_SHORT_LABELS } from "./schedule-format";

// A escala do próprio colaborador nos próximos 14 dias (spec 0196, RF-10). Só a dele.

export function MySchedule() {
  const { data } = useMySchedule();
  const days = data?.days ?? [];
  if (days.length === 0) return null;

  return (
    <div className="flex flex-col gap-2 rounded-[20px] border bg-card p-4">
      <p className="flex items-center gap-2 text-sm font-semibold">
        <CalendarDays className="size-4 text-primary" /> Minha escala
      </p>
      <div className="scroll-hidden-x -mx-4 flex gap-2 overflow-x-auto px-4">
        {days.map((day) => (
          <div
            key={day.dateKey}
            className={cn(
              "flex w-24 shrink-0 flex-col gap-0.5 rounded-[14px] px-3 py-2 text-xs",
              day.kind === "OFF" ? "bg-success/10 text-success" : day.kind === "VACATION" ? "bg-info/15 text-info" : "bg-primary/10",
            )}
          >
            <span className="font-semibold">
              {WEEKDAY_SHORT_LABELS[weekdayOfDateKey(day.dateKey)]} {Number(day.dateKey.slice(8))}
            </span>
            <span className="leading-tight">{describeShift(day)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
