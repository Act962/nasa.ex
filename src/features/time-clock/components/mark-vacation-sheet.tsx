"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { GUIDE_RESULT_KINDS } from "@/features/astro-guides/lib/result-kinds";
import { emitTourResult } from "@/features/tour/store";
import { useMarkVacation } from "../hooks/use-time-clock-labor-risks";
import { useMemberHistory } from "../hooks/use-time-clock-schedule";
import { VACATION_DAYS_PER_PERIOD } from "../lib/labor-risks";
import { addDaysToDateKey } from "../lib/zoned-time";
import type { ScheduleMember } from "./schedule-panel";
import { formatDateKeyShort } from "./schedule-format";
import { TimeClockSheet } from "./time-clock-sheet";

// "Marcar férias" (spec 0197, RF-4): grava dias corridos como Férias na escala e mostra o saldo.

interface MarkVacationSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  members: ScheduleMember[];
  todayKey: string;
}

export function MarkVacationSheet({ open, onOpenChange, members, todayKey }: MarkVacationSheetProps) {
  if (!open) return null;
  return <MarkVacationSheetBody onOpenChange={onOpenChange} members={members} todayKey={todayKey} />;
}

function MarkVacationSheetBody({ onOpenChange, members, todayKey }: Omit<MarkVacationSheetProps, "open">) {
  const markVacation = useMarkVacation();
  const [memberId, setMemberId] = useState(members.length === 1 ? members[0].memberId : "");
  const [fromDateKey, setFromDateKey] = useState(todayKey);
  const [daysText, setDaysText] = useState(String(VACATION_DAYS_PER_PERIOD));
  const history = useMemberHistory(memberId, { enabled: !!memberId });

  const days = Number(daysText);
  const isDaysValid = Number.isInteger(days) && days >= 1 && days <= VACATION_DAYS_PER_PERIOD;
  const lastDateKey = isDaysValid && fromDateKey ? addDaysToDateKey(fromDateKey, days - 1) : null;
  const vacation = history.data?.vacation;
  const validationError = !memberId
    ? "Escolha o colaborador."
    : !fromDateKey
      ? "Escolha o primeiro dia."
      : !isDaysValid
        ? `Informe de 1 a ${VACATION_DAYS_PER_PERIOD} dias.`
        : null;

  const handleSave = () => {
    if (validationError) return;
    markVacation.mutate(
      { memberId, fromDateKey, days },
      {
        onSuccess: (result) => {
          toast.success(
            result.replacedDays > 0
              ? `${result.markedDays} dias de férias marcados. ${result.replacedDays} dia(s) da escala foram trocados.`
              : `${result.markedDays} dias de férias marcados.`,
          );
          emitTourResult({ kind: GUIDE_RESULT_KINDS.timeClockVacationMarked });
          onOpenChange(false);
        },
        onError: (error) => toast.error(error.message || "Não foi possível marcar as férias."),
      },
    );
  };

  return (
    <TimeClockSheet
      open
      onOpenChange={onOpenChange}
      title="Marcar férias"
      description="Os dias viram Férias na escala e substituem o turno ou a folga que estava neles."
      footer={
        <Button className="w-full rounded-full" onClick={handleSave} disabled={markVacation.isPending || !!validationError}>
          Marcar férias
        </Button>
      }
    >
      <div className="flex flex-col gap-5">
        <div className="flex flex-col gap-1.5">
          <Label>Colaborador</Label>
          <Select value={memberId} onValueChange={setMemberId}>
            <SelectTrigger className="h-11 w-full rounded-full">
              <SelectValue placeholder="Escolha o colaborador" />
            </SelectTrigger>
            <SelectContent>
              {members.map((member) => (
                <SelectItem key={member.memberId} value={member.memberId}>
                  {member.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="vacation-start">Primeiro dia</Label>
            <Input id="vacation-start" type="date" className="h-11 rounded-full" value={fromDateKey} onChange={(event) => setFromDateKey(event.target.value)} />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="vacation-days">Dias corridos</Label>
            <Input
              id="vacation-days"
              inputMode="numeric"
              className="h-11 rounded-full"
              value={daysText}
              onChange={(event) => setDaysText(event.target.value.replace(/\D/g, "").slice(0, 2))}
            />
          </div>
        </div>
        {lastDateKey && <p className="text-sm text-muted-foreground">Volta ao trabalho depois de {formatDateKeyShort(lastDateKey)}.</p>}

        {memberId && vacation && (
          <div className="rounded-[18px] bg-muted/50 p-4 text-sm">
            {vacation.status === "NO_ADMISSION" ? (
              <p className="text-muted-foreground">
                Sem data de admissão: preencha em Equipe → Configurar para o Ponto calcular o saldo e o prazo.
              </p>
            ) : (
              <>
                <p className="font-medium">
                  Saldo hoje: {vacation.remainingDays} dia(s)
                  {isDaysValid && vacation.remainingDays > 0 && ` · depois: ${Math.max(0, vacation.remainingDays - days)}`}
                </p>
                {vacation.status === "OVERDUE" && <p className="text-destructive">Há férias vencidas: o prazo para dar já passou.</p>}
                {vacation.nextDeadlineKey && (
                  <p className="text-muted-foreground">Próximo prazo para dar: {formatDateKeyShort(vacation.nextDeadlineKey)}.</p>
                )}
              </>
            )}
          </div>
        )}

        {validationError && memberId && <p className="text-sm text-destructive">{validationError}</p>}
      </div>
    </TimeClockSheet>
  );
}
