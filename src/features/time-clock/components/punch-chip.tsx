"use client";

import { Ban, CircleCheck, MapPinOff, PenLine } from "lucide-react";
import { cn } from "@/lib/utils";

// Pílula de uma marcação: horário + situação (válida, sem localização, incluída, anulada).

export interface PunchChipData {
  id: string;
  clock: string;
  source: "APP" | "MANUAL";
  locationStatus: "OK" | "IMPRECISE" | "MISSING";
  isVoided: boolean;
  voidReason: string | null;
  note: string | null;
}

export function describePunch(punch: PunchChipData): string {
  if (punch.isVoided) return `Anulada: ${punch.voidReason ?? ""}`;
  if (punch.source === "MANUAL") return `Incluída pelo gestor${punch.note ? `: ${punch.note}` : ""}`;
  if (punch.locationStatus === "MISSING") return "Marcada sem localização";
  if (punch.locationStatus === "IMPRECISE") return "Localização imprecisa";
  return "Marcação válida";
}

export function PunchChip({ punch, onClick }: { punch: PunchChipData; onClick?: () => void }) {
  const hasLocationIssue = punch.locationStatus !== "OK";
  const Icon = punch.isVoided ? Ban : punch.source === "MANUAL" ? PenLine : hasLocationIssue ? MapPinOff : CircleCheck;
  return (
    <button
      type="button"
      title={describePunch(punch)}
      onClick={onClick}
      disabled={!onClick}
      className={cn(
        "inline-flex h-9 items-center justify-center gap-1.5 rounded-full px-3 text-sm font-semibold tabular-nums transition-colors",
        punch.isVoided
          ? "bg-muted text-muted-foreground line-through"
          : hasLocationIssue && punch.source === "APP"
            ? "bg-destructive/10 text-destructive"
            : "bg-primary/10 text-primary",
        onClick && "hover:opacity-80",
      )}
    >
      <Icon className="size-4 shrink-0" />
      {punch.clock}
    </button>
  );
}
