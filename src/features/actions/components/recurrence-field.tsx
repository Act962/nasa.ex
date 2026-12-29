"use client";

import { Repeat2Icon } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { GUIDE_ANCHORS } from "@/features/astro-guides/lib/anchors";
import { ACTION_RECURRENCES, ACTION_RECURRENCE_LABEL, type ActionRecurrenceValue } from "../lib/action-recurrence";
import { DatePicker } from "./data-picker";

// Campo "Repetir" da ação (spec 0203, RF-1 e RF-2).

const NO_RECURRENCE = "none";

export function RecurrenceField({
  recurrence,
  endsAt,
  hasDueDate,
  onChange,
  compact = false,
  disabled = false,
}: {
  recurrence: ActionRecurrenceValue | null | undefined;
  endsAt: Date | null | undefined;
  hasDueDate: boolean;
  onChange: (value: { recurrence: ActionRecurrenceValue | null; recurrenceEndsAt: Date | null }) => void;
  compact?: boolean;
  disabled?: boolean;
}) {
  const isDisabled = disabled || !hasDueDate;
  const triggerClass = compact ? "h-8 text-xs" : "";
  return (
    <div className="space-y-2">
      <Select
        value={recurrence ?? NO_RECURRENCE}
        disabled={isDisabled}
        onValueChange={(value) =>
          onChange({
            recurrence: value === NO_RECURRENCE ? null : (value as ActionRecurrenceValue),
            recurrenceEndsAt: value === NO_RECURRENCE ? null : endsAt ?? null,
          })
        }
      >
        <SelectTrigger className={cn("w-full", triggerClass)} data-guide={GUIDE_ANCHORS.actionRecurrence.id}>
          <Repeat2Icon className="mr-1 size-3.5 text-muted-foreground" />
          <SelectValue placeholder="Não repete" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={NO_RECURRENCE}>Não repete</SelectItem>
          {ACTION_RECURRENCES.map((value) => (
            <SelectItem key={value} value={value}>
              {ACTION_RECURRENCE_LABEL[value]}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {!hasDueDate && <p className="text-xs text-muted-foreground">Defina a data de entrega para repetir.</p>}
      {recurrence && (
        <DatePicker
          value={endsAt ?? undefined}
          onChange={(date) => onChange({ recurrence, recurrenceEndsAt: date ?? null })}
          placeholder="Repete até (opcional)"
          className={compact ? "h-8 border-input text-xs" : undefined}
        />
      )}
    </div>
  );
}
