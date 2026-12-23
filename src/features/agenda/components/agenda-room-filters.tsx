"use client";

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";

// Filtros por especialidade, procedimento e sala, e a troca da visão do dia (spec 0192, RF-21 e RF-22).

export const ALL_FILTER_VALUE = "__all__";
export const NO_ROOM_FILTER_VALUE = "__no_room__";

export type DayGrouping = "agenda" | "room";

export interface AgendaRoomFilterState {
  specialty: string;
  procedureTagId: string;
  roomId: string;
}

export const EMPTY_ROOM_FILTERS: AgendaRoomFilterState = {
  specialty: ALL_FILTER_VALUE,
  procedureTagId: ALL_FILTER_VALUE,
  roomId: ALL_FILTER_VALUE,
};

interface AgendaRoomFiltersProps {
  specialties: string[];
  procedures: { id: string; name: string }[];
  rooms: { id: string; name: string }[];
  filters: AgendaRoomFilterState;
  onFiltersChange: (filters: AgendaRoomFilterState) => void;
  dayGrouping: DayGrouping | null;
  onDayGroupingChange: (grouping: DayGrouping) => void;
  onManageRooms: () => void;
  vocabulary: { roomLabel: string; roomLabelPlural: string; procedureLabel: string | null };
}

function FilterSelect({
  value,
  onChange,
  allLabel,
  options,
}: {
  value: string;
  onChange: (value: string) => void;
  allLabel: string;
  options: { value: string; label: string }[];
}) {
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger size="sm" className={cn("h-8 w-auto min-w-32 rounded-full text-xs", value !== ALL_FILTER_VALUE && "border-foreground/40 bg-muted")}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={ALL_FILTER_VALUE}>{allLabel}</SelectItem>
        {options.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export function AgendaRoomFilters({
  specialties,
  procedures,
  rooms,
  filters,
  onFiltersChange,
  dayGrouping,
  onDayGroupingChange,
  onManageRooms,
  vocabulary,
}: AgendaRoomFiltersProps) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      {specialties.length > 0 && (
        <FilterSelect
          value={filters.specialty}
          onChange={(specialty) => onFiltersChange({ ...filters, specialty })}
          allLabel="Especialidades"
          options={specialties.map((specialty) => ({ value: specialty, label: specialty }))}
        />
      )}
      {procedures.length > 0 && (
        <FilterSelect
          value={filters.procedureTagId}
          onChange={(procedureTagId) => onFiltersChange({ ...filters, procedureTagId })}
          allLabel={vocabulary.procedureLabel ?? "Procedimentos"}
          options={procedures.map((procedure) => ({ value: procedure.id, label: procedure.name }))}
        />
      )}
      {rooms.length > 0 && (
        <FilterSelect
          value={filters.roomId}
          onChange={(roomId) => onFiltersChange({ ...filters, roomId })}
          allLabel={vocabulary.roomLabelPlural}
          options={[
            ...rooms.map((room) => ({ value: room.id, label: room.name })),
            { value: NO_ROOM_FILTER_VALUE, label: `Sem ${vocabulary.roomLabel.toLowerCase()}` },
          ]}
        />
      )}
      {dayGrouping && rooms.length > 0 && (
        <div className="flex rounded-full bg-muted p-0.5 text-xs">
          {(["agenda", "room"] as const).map((grouping) => (
            <button
              key={grouping}
              type="button"
              onClick={() => onDayGroupingChange(grouping)}
              aria-pressed={dayGrouping === grouping}
              className={cn(
                "rounded-full px-3 py-1 font-medium transition",
                dayGrouping === grouping ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {grouping === "agenda" ? "Por profissional" : `Por ${vocabulary.roomLabel.toLowerCase()}`}
            </button>
          ))}
        </div>
      )}
      <button type="button" onClick={onManageRooms} className="text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline">
        Configurar {vocabulary.roomLabelPlural.toLowerCase()}
      </button>
    </div>
  );
}
