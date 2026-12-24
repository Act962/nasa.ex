"use client";

import { DoorOpenIcon, TagsIcon } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { useAgendaProcedures, useAgendaRooms, useAgendaVocabulary } from "../hooks/use-agenda-rooms";

// Sala e procedimentos do agendamento (spec 0192, RF-16, RF-18 e RF-20). Os rótulos vêm da empresa.

const NO_ROOM_VALUE = "__no_room__";

interface RoomPickerProps {
  value: string | null;
  onChange: (roomId: string | null) => void;
  /** Horário da consulta: as salas ocupadas nele aparecem desabilitadas (RF-18). */
  period: { startsAt: Date; endsAt: Date } | null;
  excludeAppointmentId?: string;
  disabled?: boolean;
}

export function RoomPicker({ value, onChange, period, excludeAppointmentId, disabled }: RoomPickerProps) {
  const { rooms, isLoading } = useAgendaRooms({ period: period ? { ...period, excludeAppointmentId } : null });
  const { vocabulary } = useAgendaVocabulary();
  if (!isLoading && rooms.length === 0) return null;

  const selectedRoom = rooms.find((room) => room.id === value);
  return (
    <div className="space-y-1.5">
      <p className="flex items-center gap-1.5 text-sm font-medium">
        <DoorOpenIcon className="size-4 text-muted-foreground" />
        {vocabulary.roomLabel}
      </p>
      <Select
        value={value ?? NO_ROOM_VALUE}
        onValueChange={(next) => onChange(next === NO_ROOM_VALUE ? null : next)}
        disabled={disabled || isLoading}
      >
        <SelectTrigger className="h-11 w-full sm:h-9">
          <SelectValue placeholder={vocabulary.roomLabel} />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={NO_ROOM_VALUE}>Sem {vocabulary.roomLabel.toLowerCase()}</SelectItem>
          {rooms.map((room) => (
            <SelectItem key={room.id} value={room.id} disabled={!!room.busy && room.id !== value}>
              <span className="flex flex-col">
                <span>{room.name}</span>
                {room.busy && room.id !== value && <span className="text-[11px] text-muted-foreground">{room.busy}</span>}
              </span>
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {selectedRoom?.busy && <p className="text-xs text-destructive">{selectedRoom.busy}</p>}
    </div>
  );
}

interface ProcedurePickerProps {
  value: string[];
  onChange: (procedureTagIds: string[]) => void;
  disabled?: boolean;
}

export function ProcedurePicker({ value, onChange, disabled }: ProcedurePickerProps) {
  const { procedures, isLoading } = useAgendaProcedures();
  const { vocabulary } = useAgendaVocabulary();
  if (isLoading || procedures.length === 0) return null;

  const selected = new Set(value);
  const toggle = (tagId: string) => onChange(selected.has(tagId) ? value.filter((id) => id !== tagId) : [...value, tagId]);
  return (
    <div className="space-y-1.5">
      <p className="flex items-center gap-1.5 text-sm font-medium">
        <TagsIcon className="size-4 text-muted-foreground" />
        {vocabulary.procedureLabel}
      </p>
      <div className="flex flex-wrap gap-1.5">
        {procedures.map((procedure) => {
          const isSelected = selected.has(procedure.id);
          const color = procedure.color ?? "#1447e6";
          return (
            <button
              key={procedure.id}
              type="button"
              disabled={disabled}
              onClick={() => toggle(procedure.id)}
              aria-pressed={isSelected}
              className={cn(
                "flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition disabled:opacity-60",
                isSelected ? "border-transparent text-white" : "bg-background text-foreground hover:bg-muted",
              )}
              style={isSelected ? { backgroundColor: color } : undefined}
            >
              {!isSelected && <span className="size-2 rounded-full" style={{ backgroundColor: color }} />}
              {procedure.name}
            </button>
          );
        })}
      </div>
    </div>
  );
}
