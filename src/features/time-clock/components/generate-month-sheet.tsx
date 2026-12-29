"use client";

import { useState } from "react";
import { toast } from "sonner";
import { GUIDE_RESULT_KINDS } from "@/features/astro-guides/lib/result-kinds";
import { emitTourResult } from "@/features/tour/store";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { useGenerateScheduleMonth } from "../hooks/use-time-clock-schedule";
import { PATTERN_PRESETS, shiftWorkMinutes, validateWorkShift } from "../lib/schedule";
import { formatDurationMinutes, formatMinutesAsClock, formatMonthLabel, parseClockToMinutes } from "../lib/zoned-time";
import type { ScheduleMember } from "./schedule-panel";
import { groupByCargo, WEEKDAY_SHORT_LABELS } from "./schedule-format";
import { TimeClockSheet } from "./time-clock-sheet";

// "Gerar mês 5x2" (spec 0196, RF-5 e RF-6): preenche o mês dos colaboradores escolhidos.

const WEEKDAY_ORDER = [1, 2, 3, 4, 5, 6, 0];
const DEFAULT_OFF_WEEKDAYS = [6, 0];

function toggleListItem<Item>(list: Item[], item: Item): Item[] {
  return list.includes(item) ? list.filter((value) => value !== item) : [...list, item];
}

interface GenerateMonthSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  monthKey: string;
  members: ScheduleMember[];
}

export function GenerateMonthSheet({ open, onOpenChange, monthKey, members }: GenerateMonthSheetProps) {
  if (!open) return null;
  return <GenerateMonthSheetBody key={monthKey} onOpenChange={onOpenChange} monthKey={monthKey} members={members} />;
}

function GenerateMonthSheetBody({ onOpenChange, monthKey, members }: Omit<GenerateMonthSheetProps, "open">) {
  const generateMonth = useGenerateScheduleMonth();
  const firstPreset = PATTERN_PRESETS[0];
  const [selectedMemberIds, setSelectedMemberIds] = useState<string[]>(members.map((member) => member.memberId));
  const cargoGroups = groupByCargo(members);
  const [startClock, setStartClock] = useState(formatMinutesAsClock(firstPreset.startMinute));
  const [endClock, setEndClock] = useState(formatMinutesAsClock(firstPreset.endMinute));
  const [breakMinutes, setBreakMinutes] = useState(String(firstPreset.breakMinutes));
  const [offWeekdays, setOffWeekdays] = useState<number[]>(DEFAULT_OFF_WEEKDAYS);
  const [holidayAsOff, setHolidayAsOff] = useState(true);
  const [replaceExisting, setReplaceExisting] = useState(false);
  const [fromToday, setFromToday] = useState(false);

  const startMinute = parseClockToMinutes(startClock);
  const endMinute = parseClockToMinutes(endClock);
  const breakValue = Number(breakMinutes) || 0;
  const validationError =
    selectedMemberIds.length === 0
      ? "Escolha ao menos um colaborador."
      : startMinute == null || endMinute == null
        ? "Preencha a entrada e a saída."
        : validateWorkShift(startMinute, endMinute, breakValue);
  const dailyMinutes =
    startMinute != null && endMinute != null ? shiftWorkMinutes({ kind: "WORK", startMinute, endMinute, breakMinutes: breakValue }) : 0;
  const weeklyMinutes = dailyMinutes * (7 - offWeekdays.length);

  const applyPreset = (preset: (typeof PATTERN_PRESETS)[number]) => {
    setStartClock(formatMinutesAsClock(preset.startMinute));
    setEndClock(formatMinutesAsClock(preset.endMinute));
    setBreakMinutes(String(preset.breakMinutes));
    setOffWeekdays(DEFAULT_OFF_WEEKDAYS);
  };


  const handleGenerate = () => {
    if (validationError || startMinute == null || endMinute == null) return;
    generateMonth.mutate(
      {
        monthKey,
        memberIds: selectedMemberIds,
        startMinute,
        endMinute,
        breakMinutes: breakValue,
        offWeekdays,
        holidayAsOff,
        replaceExisting,
        fromToday,
      },
      {
        onSuccess: (result) => {
          toast.success(`${result.createdDays} dia(s) preenchido(s) para ${result.memberCount} colaborador(es).`);
          emitTourResult({ kind: GUIDE_RESULT_KINDS.timeClockScheduleGenerated });
          onOpenChange(false);
        },
        onError: (error) => toast.error(error.message || "Não foi possível gerar a escala."),
      },
    );
  };

  return (
    <TimeClockSheet
      open
      onOpenChange={onOpenChange}
      title="Gerar mês 5x2"
      description={`Preenche ${formatMonthLabel(monthKey)}. Depois você ajusta dia a dia.`}
      footer={
        <Button className="w-full rounded-full" onClick={handleGenerate} disabled={generateMonth.isPending || !!validationError}>
          Gerar escala
        </Button>
      }
    >
      <div className="flex flex-col gap-5">
        <div className="flex flex-col gap-2">
          <Label>Jornada pronta</Label>
          <div className="flex flex-wrap gap-2">
            {PATTERN_PRESETS.map((preset) => (
              <Button key={preset.id} variant="outline" size="sm" className="rounded-full" onClick={() => applyPreset(preset)}>
                {preset.label}
              </Button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-3 gap-3">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="generate-start">Entrada</Label>
            <Input id="generate-start" type="time" className="h-11 rounded-full" value={startClock} onChange={(event) => setStartClock(event.target.value)} />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="generate-end">Saída</Label>
            <Input id="generate-end" type="time" className="h-11 rounded-full" value={endClock} onChange={(event) => setEndClock(event.target.value)} />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="generate-break">Intervalo (min)</Label>
            <Input id="generate-break" type="number" inputMode="numeric" min={0} className="h-11 rounded-full" value={breakMinutes} onChange={(event) => setBreakMinutes(event.target.value)} />
          </div>
        </div>

        <div className="flex flex-col gap-2">
          <Label>Dias de folga na semana</Label>
          <div className="grid grid-cols-7 gap-1">
            {WEEKDAY_ORDER.map((weekday) => (
              <button
                key={weekday}
                type="button"
                onClick={() => setOffWeekdays(toggleListItem(offWeekdays, weekday))}
                className={cn(
                  "h-10 rounded-full text-xs font-semibold transition",
                  offWeekdays.includes(weekday) ? "bg-success/15 text-success ring-1 ring-success/40" : "bg-muted text-muted-foreground",
                )}
              >
                {WEEKDAY_SHORT_LABELS[weekday]}
              </button>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">
            {formatDurationMinutes(dailyMinutes)} por dia · {formatDurationMinutes(weeklyMinutes)} na semana
            {offWeekdays.length !== 2 && " · o 5x2 tem 2 folgas"}
          </p>
        </div>

        <div className="flex flex-col gap-3">
          <SwitchRow id="holiday-off" label="Feriado nacional vira folga" checked={holidayAsOff} onChange={setHolidayAsOff} />
          <SwitchRow id="from-today" label="Preencher só a partir de hoje" checked={fromToday} onChange={setFromToday} />
          <SwitchRow id="replace" label="Substituir dias já preenchidos" checked={replaceExisting} onChange={setReplaceExisting} />
        </div>

        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <Label>Colaboradores</Label>
            <button
              type="button"
              className="text-xs font-semibold text-primary"
              onClick={() =>
                setSelectedMemberIds(selectedMemberIds.length === members.length ? [] : members.map((member) => member.memberId))
              }
            >
              {selectedMemberIds.length === members.length ? "Desmarcar todos" : "Marcar todos"}
            </button>
          </div>
          <p className="text-xs text-muted-foreground">
            {selectedMemberIds.length} de {members.length} marcado(s)
          </p>
          {cargoGroups.length > 1 && (
            <div className="flex flex-wrap gap-1.5">
              {cargoGroups.map((group) => {
                const groupIds = group.members.map((member) => member.memberId);
                const isWholeGroupSelected = groupIds.every((memberId) => selectedMemberIds.includes(memberId));
                return (
                  <button
                    key={group.cargo}
                    type="button"
                    onClick={() =>
                      setSelectedMemberIds(
                        isWholeGroupSelected
                          ? selectedMemberIds.filter((memberId) => !groupIds.includes(memberId))
                          : [...new Set([...selectedMemberIds, ...groupIds])],
                      )
                    }
                    className={cn(
                      "rounded-full border px-3 py-1.5 text-xs font-medium transition",
                      isWholeGroupSelected ? "border-foreground bg-foreground text-background" : "text-muted-foreground",
                    )}
                  >
                    {group.cargo} · {group.members.length}
                  </button>
                );
              })}
            </div>
          )}
          <div className="flex flex-col gap-1">
            {members.map((member) => (
              <label key={member.memberId} className="flex min-h-11 items-center gap-3 rounded-full bg-muted/50 px-4 text-sm">
                <Checkbox
                  checked={selectedMemberIds.includes(member.memberId)}
                  onCheckedChange={() => setSelectedMemberIds(toggleListItem(selectedMemberIds, member.memberId))}
                />
                <span className="truncate">{member.name}</span>
              </label>
            ))}
          </div>
        </div>

        {validationError && <p className="text-sm text-destructive">{validationError}</p>}
      </div>
    </TimeClockSheet>
  );
}

function SwitchRow({ id, label, checked, onChange }: { id: string; label: string; checked: boolean; onChange: (checked: boolean) => void }) {
  return (
    <label htmlFor={id} className="flex min-h-11 items-center justify-between gap-3 rounded-[18px] bg-muted/50 px-4">
      <span className="text-sm">{label}</span>
      <Switch id={id} checked={checked} onCheckedChange={onChange} />
    </label>
  );
}
