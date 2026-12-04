"use client";

import { useMemo, useState } from "react";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";
import { useMyPunches } from "../hooks/use-time-clock";
import { addDaysToDateKey, toLocalParts } from "../lib/zoned-time";
import { PunchDayGroups } from "./punch-day-groups";

// "Minhas marcações" (RF-5): últimos 7 dias, 30 dias ou o mês atual.

const RANGE_OPTIONS = [
  { id: "7", label: "Últimos 7 dias" },
  { id: "30", label: "Últimos 30 dias" },
  { id: "month", label: "Este mês" },
] as const;

type RangeId = (typeof RANGE_OPTIONS)[number]["id"];

function toRange(rangeId: RangeId, timeZone: string) {
  const todayKey = toLocalParts(new Date(), timeZone).dateKey;
  if (rangeId === "month") return { fromDateKey: `${todayKey.slice(0, 7)}-01`, toDateKey: todayKey };
  return { fromDateKey: addDaysToDateKey(todayKey, -(Number(rangeId) - 1)), toDateKey: todayKey };
}

export function MyPunches({ timeZone }: { timeZone: string }) {
  const [rangeId, setRangeId] = useState<RangeId>("7");
  const range = useMemo(() => toRange(rangeId, timeZone), [rangeId, timeZone]);
  const { data, isLoading } = useMyPunches(range);

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-4">
      <div className="scroll-hidden-x -mx-4 flex gap-2 overflow-x-auto px-4 md:mx-0 md:px-0">
        {RANGE_OPTIONS.map((option) => (
          <button
            key={option.id}
            type="button"
            onClick={() => setRangeId(option.id)}
            className={cn(
              "h-9 shrink-0 rounded-full px-4 text-sm font-medium transition-colors",
              rangeId === option.id ? "bg-foreground text-background" : "bg-muted text-muted-foreground hover:text-foreground",
            )}
          >
            {option.label}
          </button>
        ))}
      </div>
      {isLoading ? (
        <div className="grid h-40 place-items-center">
          <Spinner className="size-6" />
        </div>
      ) : (
        <PunchDayGroups punches={data?.punches ?? []} />
      )}
    </div>
  );
}
