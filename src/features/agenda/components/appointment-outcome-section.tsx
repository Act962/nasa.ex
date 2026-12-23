"use client";

import { useState } from "react";
import dayjs from "dayjs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { useQueryAgendasByTracking } from "../hooks/use-agenda";
import { useSaveOutcome } from "../hooks/use-agenda-presence";

// Desfecho da consulta (spec 0192, RF-9a a RF-9c): substitui o "Próximo retorno: data — Obs." do grupo de retornos.

const SAME_AGENDA_VALUE = "__same__";
const QUICK_RETURNS = [
  { label: "7 dias", days: 7 },
  { label: "15 dias", days: 15 },
  { label: "30 dias", days: 30 },
  { label: "3 meses", days: 90 },
];

interface AppointmentOutcomeSectionProps {
  appointment: {
    id: string;
    agendaId: string;
    status: string;
    inServiceAt?: Date | string | null;
    nextReturnAt?: Date | string | null;
    nextReturnMode?: "ONLINE" | "IN_PERSON" | null;
    nextReturnAgendaId?: string | null;
    isDischarge?: boolean | null;
    outcomeNote?: string | null;
    outcomeAt?: Date | string | null;
  };
}

export function AppointmentOutcomeSection({ appointment }: AppointmentOutcomeSectionProps) {
  const saveOutcome = useSaveOutcome();
  const { data: agendasData } = useQueryAgendasByTracking(undefined);
  const agendas = agendasData?.agendas ?? [];
  const [nextReturnDate, setNextReturnDate] = useState(appointment.nextReturnAt ? dayjs(appointment.nextReturnAt).format("YYYY-MM-DD") : "");
  const [nextReturnMode, setNextReturnMode] = useState<"ONLINE" | "IN_PERSON">(appointment.nextReturnMode ?? "IN_PERSON");
  const [indicatedAgendaId, setIndicatedAgendaId] = useState(appointment.nextReturnAgendaId ?? SAME_AGENDA_VALUE);
  const [isDischarge, setIsDischarge] = useState(!!appointment.isDischarge);
  const [note, setNote] = useState(appointment.outcomeNote ?? "");

  const isVisible = appointment.status === "DONE" || !!appointment.inServiceAt;
  if (!isVisible) return null;

  const save = () =>
    saveOutcome.mutate({
      appointmentId: appointment.id,
      nextReturnAt: !isDischarge && nextReturnDate ? dayjs(`${nextReturnDate}T09:00`).toDate() : null,
      nextReturnMode: !isDischarge && nextReturnDate ? nextReturnMode : null,
      nextReturnAgendaId: indicatedAgendaId === SAME_AGENDA_VALUE ? null : indicatedAgendaId,
      isDischarge,
      outcomeNote: note.trim() || null,
    });

  return (
    <div className="mt-3 space-y-3 px-1">
      <div className="flex items-center justify-between">
        <p className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">Desfecho da consulta</p>
        {appointment.outcomeAt && (
          <span className="text-[11px] text-muted-foreground">Salvo {dayjs(appointment.outcomeAt).format("DD/MM HH:mm")}</span>
        )}
      </div>

      <label className="flex items-center justify-between gap-2 text-sm">
        Alta
        <Switch checked={isDischarge} onCheckedChange={setIsDischarge} disabled={saveOutcome.isPending} />
      </label>

      {!isDischarge && (
        <div className="space-y-2">
          <p className="text-sm">Próximo retorno</p>
          <div className="flex flex-wrap gap-1.5">
            {QUICK_RETURNS.map((option) => {
              const date = dayjs().add(option.days, "day").format("YYYY-MM-DD");
              return (
                <button
                  key={option.days}
                  type="button"
                  onClick={() => setNextReturnDate(date)}
                  className={cn(
                    "rounded-full border px-2.5 py-1 text-xs transition",
                    nextReturnDate === date ? "border-foreground/40 bg-muted" : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {option.label}
                </button>
              );
            })}
          </div>
          <div className="flex gap-2">
            <Input type="date" value={nextReturnDate} onChange={(event) => setNextReturnDate(event.target.value)} className="h-9" />
            <Select value={nextReturnMode} onValueChange={(mode) => setNextReturnMode(mode as "ONLINE" | "IN_PERSON")}>
              <SelectTrigger className="h-9 w-36">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="IN_PERSON">Presencial</SelectItem>
                <SelectItem value="ONLINE">Online</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
      )}

      <div className="space-y-1">
        <p className="text-sm">Indicação</p>
        <Select value={indicatedAgendaId} onValueChange={setIndicatedAgendaId}>
          <SelectTrigger className="h-9 w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={SAME_AGENDA_VALUE}>Mesma agenda</SelectItem>
            {agendas
              .filter((agenda) => agenda.id !== appointment.agendaId)
              .map((agenda) => (
                <SelectItem key={agenda.id} value={agenda.id}>
                  {agenda.name}
                </SelectItem>
              ))}
          </SelectContent>
        </Select>
      </div>

      <Textarea
        value={note}
        onChange={(event) => setNote(event.target.value)}
        placeholder="Observação (ex.: avaliar glúteo, pedir orçamento)"
        rows={2}
        maxLength={1000}
      />

      <Button type="button" onClick={save} disabled={saveOutcome.isPending} className="w-full rounded-full">
        Salvar desfecho
      </Button>
    </div>
  );
}
