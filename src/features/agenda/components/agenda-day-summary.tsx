"use client";

import { cn } from "@/lib/utils";
import { PRESENCE_STATES, presenceLabel, type PresenceState } from "../lib/presence";

// Resumo do dia (spec 0192, RF-7): aguardando, na recepção, no local, em atendimento e concluídos. Clicar filtra.

interface AgendaDaySummaryProps {
  counts: Record<PresenceState, number>;
  filter: PresenceState | null;
  onFilterChange: (state: PresenceState | null) => void;
  roomLabel: string;
}

export function AgendaDaySummary({ counts, filter, onFilterChange, roomLabel }: AgendaDaySummaryProps) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {PRESENCE_STATES.map((state) => (
        <button
          key={state}
          type="button"
          onClick={() => onFilterChange(filter === state ? null : state)}
          aria-pressed={filter === state}
          className={cn(
            "flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs transition",
            filter === state ? "border-foreground/40 bg-muted text-foreground" : "text-muted-foreground hover:text-foreground",
          )}
        >
          <span className="font-semibold tabular-nums text-foreground">{counts[state]}</span>
          {presenceLabel(state, roomLabel)}
        </button>
      ))}
    </div>
  );
}
