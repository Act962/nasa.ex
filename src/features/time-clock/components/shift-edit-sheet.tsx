"use client";

import { useState } from "react";
import { AlertTriangle } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { useClearShift, useSaveShift } from "../hooks/use-time-clock-schedule";
import { validateWorkShift, type LawWarning, type ScheduleShift, type ShiftKind } from "../lib/schedule";
import { formatMinutesAsClock, parseClockToMinutes } from "../lib/zoned-time";
import { describeShift } from "./schedule-format";
import { TimeClockSheet } from "./time-clock-sheet";

// Edição de um dia da escala de um colaborador (spec 0196, RF-4).

export interface ShiftTarget {
  memberId: string;
  memberName: string;
  dateKey: string;
  shift: ScheduleShift | undefined;
  warnings: LawWarning[];
}

const DEFAULT_START = "08:00";
const DEFAULT_END = "17:48";
const DEFAULT_BREAK_MINUTES = 60;

function formatDayLabel(dateKey: string) {
  const [year, month, day] = dateKey.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day)).toLocaleDateString("pt-BR", {
    timeZone: "UTC",
    weekday: "long",
    day: "numeric",
    month: "long",
  });
}

const SHIFT_KIND_LABELS: Record<ShiftKind, string> = { WORK: "Trabalho", OFF: "Folga", VACATION: "Férias" };

export function ShiftEditSheet({ target, onOpenChange }: { target: ShiftTarget | null; onOpenChange: (open: boolean) => void }) {
  if (!target) return null;
  return <ShiftEditSheetBody key={`${target.memberId}-${target.dateKey}`} target={target} onOpenChange={onOpenChange} />;
}

function ShiftEditSheetBody({ target, onOpenChange }: { target: ShiftTarget; onOpenChange: (open: boolean) => void }) {
  const saveShift = useSaveShift();
  const clearShift = useClearShift();
  const { shift } = target;
  const [kind, setKind] = useState<ShiftKind>(shift?.kind ?? "WORK");
  const [startClock, setStartClock] = useState(shift?.startMinute != null ? formatMinutesAsClock(shift.startMinute) : DEFAULT_START);
  const [endClock, setEndClock] = useState(shift?.endMinute != null ? formatMinutesAsClock(shift.endMinute) : DEFAULT_END);
  const [breakMinutes, setBreakMinutes] = useState(String(shift?.kind === "WORK" ? shift.breakMinutes : DEFAULT_BREAK_MINUTES));

  const startMinute = parseClockToMinutes(startClock);
  const endMinute = parseClockToMinutes(endClock);
  const breakValue = Number(breakMinutes) || 0;
  const validationError =
    kind === "WORK"
      ? startMinute == null || endMinute == null
        ? "Preencha a entrada e a saída."
        : validateWorkShift(startMinute, endMinute, breakValue)
      : null;
  const isBusy = saveShift.isPending || clearShift.isPending;

  const handleSave = () => {
    if (validationError) return;
    const input =
      kind === "WORK"
        ? { kind, memberId: target.memberId, dateKey: target.dateKey, startMinute: startMinute ?? 0, endMinute: endMinute ?? 0, breakMinutes: breakValue }
        : { kind, memberId: target.memberId, dateKey: target.dateKey };
    saveShift.mutate(input, {
      onSuccess: () => {
        toast.success("Dia da escala salvo.");
        onOpenChange(false);
      },
      onError: (error) => toast.error(error.message || "Não foi possível salvar."),
    });
  };

  const handleClear = () => {
    clearShift.mutate(
      { memberId: target.memberId, dateKey: target.dateKey },
      {
        onSuccess: () => {
          toast.success("O dia voltou para a jornada fixa.");
          onOpenChange(false);
        },
        onError: (error) => toast.error(error.message || "Não foi possível limpar."),
      },
    );
  };

  return (
    <TimeClockSheet
      open
      onOpenChange={onOpenChange}
      title={target.memberName}
      description={`${formatDayLabel(target.dateKey)} · ${shift ? describeShift(shift) : "sem escala (jornada fixa)"}`}
      footer={
        <div className="flex gap-2">
          {shift && (
            <Button variant="outline" className="rounded-full" onClick={handleClear} disabled={isBusy}>
              Limpar
            </Button>
          )}
          <Button className="flex-1 rounded-full" onClick={handleSave} disabled={isBusy || !!validationError}>
            Salvar
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        {target.warnings.length > 0 && (
          <div className="flex flex-col gap-1.5 rounded-[16px] bg-warning/10 p-3 text-sm text-warning">
            {target.warnings.map((warning) => (
              <p key={warning.code} className="flex items-start gap-2">
                <AlertTriangle className="mt-0.5 size-4 shrink-0" /> {warning.message}
              </p>
            ))}
          </div>
        )}

        <div className="grid h-11 grid-cols-3 rounded-full bg-muted p-1">
          {(["WORK", "OFF", "VACATION"] as const).map((option) => (
            <button
              key={option}
              type="button"
              onClick={() => setKind(option)}
              className={cn("rounded-full text-sm font-semibold transition", kind === option ? "bg-background shadow-sm" : "text-muted-foreground")}
            >
              {SHIFT_KIND_LABELS[option]}
            </button>
          ))}
        </div>

        {kind === "WORK" && (
          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="shift-start">Entrada</Label>
              <Input id="shift-start" type="time" className="h-11 rounded-full" value={startClock} onChange={(event) => setStartClock(event.target.value)} />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="shift-end">Saída</Label>
              <Input id="shift-end" type="time" className="h-11 rounded-full" value={endClock} onChange={(event) => setEndClock(event.target.value)} />
            </div>
            <div className="col-span-2 flex flex-col gap-1.5">
              <Label htmlFor="shift-break">Intervalo (minutos)</Label>
              <Input
                id="shift-break"
                type="number"
                inputMode="numeric"
                min={0}
                className="h-11 rounded-full"
                value={breakMinutes}
                onChange={(event) => setBreakMinutes(event.target.value)}
              />
            </div>
            {startMinute != null && endMinute != null && endMinute < startMinute && (
              <p className="col-span-2 text-xs text-muted-foreground">O turno atravessa a meia-noite e conta para este dia.</p>
            )}
          </div>
        )}

        {validationError && <p className="text-sm text-destructive">{validationError}</p>}
      </div>
    </TimeClockSheet>
  );
}
