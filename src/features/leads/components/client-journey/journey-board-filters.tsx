"use client";

import { ListFilterIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

// Filtros de uma jornada, num botão só (spec 0193, RF-15 e RF-21).

export interface JourneyFilterValues {
  from: string;
  to: string;
  tagIds: string[];
  userIds: string[];
}

interface Option {
  id: string;
  name: string;
  color?: string | null;
}

function ChipGroup({ label, options, value, onChange }: { label: string; options: Option[]; value: string[]; onChange: (value: string[]) => void }) {
  if (options.length === 0) return null;
  return (
    <div>
      <p className="mb-1.5 text-xs font-medium text-muted-foreground">{label}</p>
      <div className="flex max-h-36 flex-wrap gap-1.5 overflow-y-auto">
        {options.map((option) => {
          const isSelected = value.includes(option.id);
          return (
            <button
              key={option.id}
              type="button"
              aria-pressed={isSelected}
              onClick={() => onChange(isSelected ? value.filter((id) => id !== option.id) : [...value, option.id])}
              className={cn(
                "flex max-w-full items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs transition",
                isSelected ? "border-transparent bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {option.color && <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: option.color }} />}
              <span className="truncate">{option.name}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function JourneyBoardFilters({
  value,
  tags,
  people,
  onChange,
}: {
  value: JourneyFilterValues;
  tags: Option[];
  people: Option[];
  onChange: (value: Partial<JourneyFilterValues>) => void;
}) {
  const activeCount = [value.from || value.to, value.tagIds.length, value.userIds.length].filter(Boolean).length;
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button type="button" variant="outline" className="h-11 shrink-0">
          <ListFilterIcon />
          Filtros
          {activeCount > 0 && <span className="rounded-full bg-primary px-1.5 text-[11px] text-primary-foreground tabular-nums">{activeCount}</span>}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 space-y-4">
        <div>
          <p className="mb-1.5 text-xs font-medium text-muted-foreground">Prazo de item em aberto</p>
          <div className="grid grid-cols-2 gap-2">
            <Input type="date" value={value.from} onChange={(event) => onChange({ from: event.target.value })} aria-label="A partir de" />
            <Input type="date" value={value.to} onChange={(event) => onChange({ to: event.target.value })} aria-label="Até" />
          </div>
        </div>
        <ChipGroup label="Etiquetas do cliente" options={tags} value={value.tagIds} onChange={(tagIds) => onChange({ tagIds })} />
        <ChipGroup label="Pessoas da equipe" options={people} value={value.userIds} onChange={(userIds) => onChange({ userIds })} />
        {activeCount > 0 && (
          <Button type="button" variant="ghost" size="sm" onClick={() => onChange({ from: "", to: "", tagIds: [], userIds: [] })}>
            Limpar filtros
          </Button>
        )}
      </PopoverContent>
    </Popover>
  );
}
