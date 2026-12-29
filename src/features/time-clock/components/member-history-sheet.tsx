"use client";

import { Spinner } from "@/components/ui/spinner";
import { formatCentsToMoney } from "@/utils/mask-money";
import { useMemberHistory } from "../hooks/use-time-clock-schedule";
import { formatDurationMinutes, formatMonthLabel } from "../lib/zoned-time";
import { formatDateKeyShort } from "./schedule-format";
import { TimeClockSheet } from "./time-clock-sheet";

// Ficha do colaborador: últimos 6 meses de jornada, folgas e horas extras (spec 0196, RF-12) e saldo de férias (spec 0197, RF-9).

interface MemberHistorySheetProps {
  member: { id: string; name: string } | null;
  onOpenChange: (open: boolean) => void;
  onOpenMonth: (monthKey: string) => void;
}

export function MemberHistorySheet({ member, onOpenChange, onOpenMonth }: MemberHistorySheetProps) {
  const { data, isLoading } = useMemberHistory(member?.id ?? "", { enabled: !!member });

  return (
    <TimeClockSheet
      open={!!member}
      onOpenChange={onOpenChange}
      title={member ? `Ficha de ${member.name}` : "Ficha"}
      description="Últimos 6 meses. Toque num mês para ver as marcações."
    >
      {isLoading || !data ? (
        <div className="grid h-40 place-items-center">
          <Spinner className="size-6" />
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          <div className="rounded-[18px] bg-muted/50 p-4 text-sm">
            <p className="font-semibold">Férias</p>
            {data.vacation.status === "NO_ADMISSION" ? (
              <p className="text-muted-foreground">Sem data de admissão. Preencha em Configurar para calcular saldo e prazo.</p>
            ) : (
              <p className={data.vacation.status === "OVERDUE" ? "text-destructive" : data.vacation.status === "DUE_SOON" ? "text-warning" : "text-muted-foreground"}>
                {data.vacation.remainingDays} dia(s) a tirar
                {data.vacation.status === "OVERDUE" && " · há férias vencidas"}
                {data.vacation.nextDeadlineKey && ` · próximo prazo ${formatDateKeyShort(data.vacation.nextDeadlineKey)}`}
              </p>
            )}
          </div>
          {data.months.map((month) => (
            <button
              key={month.monthKey}
              type="button"
              onClick={() => onOpenMonth(month.monthKey)}
              className="flex flex-col gap-2 rounded-[18px] border bg-card p-4 text-left transition hover:ring-1 hover:ring-primary/40"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold capitalize">{formatMonthLabel(month.monthKey)}</span>
                <span className="text-sm font-semibold text-primary">{formatCentsToMoney(month.extraValueCents)}</span>
              </div>
              <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs text-muted-foreground sm:grid-cols-3">
                <span>Esperado: <b className="text-foreground">{formatDurationMinutes(month.expectedMinutes)}</b></span>
                <span>Trabalhado: <b className="text-foreground">{formatDurationMinutes(month.workedMinutes)}</b></span>
                <span>Extras: <b className="text-foreground">{formatDurationMinutes(month.extraMinutes)}</b></span>
                <span>Dias trabalhados: <b className="text-foreground">{month.daysWorked}</b></span>
                <span>Folgas: <b className="text-foreground">{month.offDays}</b></span>
                {month.vacationDays > 0 && <span>Férias: <b className="text-foreground">{month.vacationDays}</b></span>}
                <span>
                  Faltas: <b className={month.absentDays > 0 ? "text-warning" : "text-foreground"}>{month.absentDays}</b>
                </span>
                {month.incompleteDays > 0 && <span className="text-warning">{month.incompleteDays} dia(s) incompleto(s)</span>}
              </div>
            </button>
          ))}
          <p className="pt-1 text-xs text-muted-foreground">
            Folgas e faltas contam só os dias com escala. Falta = dia escalado como trabalho, já passado, sem marcação.
          </p>
        </div>
      )}
    </TimeClockSheet>
  );
}
