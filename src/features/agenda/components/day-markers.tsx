"use client";

import type { Dayjs } from "dayjs";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import {
  getHoliday,
  getMobilizationEvent,
  type CalendarEventInfo,
} from "@/features/public-calendar/utils/holidays";
import { BirthdayReminder, type DayBirthday } from "./birthday-reminder";

// Feriado, data comemorativa e aniversariantes de um dia: no mês, no dia e na semana da Agenda.

interface DayMarkersProps {
  day: Dayjs;
  variableHolidays: Parameters<typeof getHoliday>[1];
  birthdays: DayBirthday[];
  discount: { percent: number; programName: string } | null;
  className?: string;
}

export function countDayMarkers(
  day: Dayjs,
  variableHolidays: Parameters<typeof getHoliday>[1],
  hasBirthdays: boolean,
): number {
  return (getHoliday(day, variableHolidays) ? 1 : 0) + (getMobilizationEvent(day) ? 1 : 0) + (hasBirthdays ? 1 : 0);
}

export function DayMarkers({ day, variableHolidays, birthdays, discount, className }: DayMarkersProps) {
  const events = [getHoliday(day, variableHolidays), getMobilizationEvent(day)].filter(
    (event): event is CalendarEventInfo => event !== null,
  );
  if (events.length === 0 && birthdays.length === 0) return null;

  return (
    <div className={cn("flex flex-col gap-0.5", className)}>
      {events.map((event) => (
        <Popover key={event.label}>
          <PopoverTrigger asChild>
            <button
              type="button"
              onClick={(clickEvent) => clickEvent.stopPropagation()}
              className={cn(
                "w-full truncate rounded px-1.5 py-0.5 text-left text-[10px] font-medium leading-tight transition-opacity hover:opacity-80",
                event.color === "amber" ? "bg-warning/20 text-warning" : "bg-info/20 text-info",
              )}
            >
              {event.label}
            </button>
          </PopoverTrigger>
          <PopoverContent className="w-72 p-3" align="start" side="right">
            <p className="text-sm font-semibold">{event.title}</p>
            <p className="mt-1 text-xs text-muted-foreground">{event.description}</p>
          </PopoverContent>
        </Popover>
      ))}
      {birthdays.length > 0 && <BirthdayReminder birthdays={birthdays} discount={discount} />}
    </div>
  );
}
