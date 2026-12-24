"use client";

import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { useJourneyStageOptions } from "@/features/leads/hooks/use-lead-client-panel";
import { useContactsFilters } from "./hooks/use-contacts-filters";

// Filtro por etapa do acompanhamento e por item vencido (spec 0193, RF-11). Só aparece quando a empresa usa jornada.

const ALL_STAGES = "__all_stages__";

export function JourneyStageFilters() {
  const stages = useJourneyStageOptions();
  const filters = useContactsFilters();
  if (stages.length === 0) return null;
  return (
    <div className="flex items-center gap-2">
      <Select value={filters.journeyStageId ?? ALL_STAGES} onValueChange={(value) => filters.setJourneyStageId(value === ALL_STAGES ? undefined : value)}>
        <SelectTrigger size="sm" className="w-[12rem]" aria-label="Etapa do acompanhamento">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={ALL_STAGES}>Todas as etapas</SelectItem>
          {stages.map((stage) => (
            <SelectItem key={stage.id} value={stage.id}>
              {stage.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Button
        variant="outline"
        size="sm"
        className={cn(filters.hasOverdueItem && "border-destructive text-destructive")}
        onClick={() => filters.setHasOverdueItem(!filters.hasOverdueItem)}
        aria-pressed={filters.hasOverdueItem}
      >
        Item vencido
      </Button>
    </div>
  );
}
