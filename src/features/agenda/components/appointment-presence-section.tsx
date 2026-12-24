"use client";

import dayjs from "dayjs";
import { DoorOpenIcon, StethoscopeIcon, Undo2Icon, UserCheckIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useAgendaVocabulary } from "../hooks/use-agenda-rooms";
import { useMarkPresence, useUndoPresence } from "../hooks/use-agenda-presence";
import { describePresence, getPresenceState, type PresenceFields } from "../lib/presence";

// Chegou, Na sala e Em atendimento no detalhe do agendamento (spec 0192, RF-1 a RF-6). Só no dia da consulta.

interface AppointmentPresenceSectionProps {
  appointment: PresenceFields & { id: string; startsAt: Date | string; room?: { name: string } | null };
}

export function AppointmentPresenceSection({ appointment }: AppointmentPresenceSectionProps) {
  const markPresence = useMarkPresence();
  const undoPresence = useUndoPresence();
  const { vocabulary } = useAgendaVocabulary();
  const state = getPresenceState(appointment);
  const isToday = dayjs(appointment.startsAt).isSame(dayjs(), "day");
  if (!isToday || !state || state === "DONE") return null;

  const isBusy = markPresence.isPending || undoPresence.isPending;
  const mark = (step: "ARRIVED" | "IN_ROOM" | "IN_SERVICE") => markPresence.mutate({ appointmentId: appointment.id, step });
  const roomName = appointment.room?.name;
  const steps = [
    { step: "ARRIVED" as const, label: "Chegou", icon: UserCheckIcon, isDone: state !== "WAITING" },
    {
      step: "IN_ROOM" as const,
      label: roomName ? `${vocabulary.roomLabel} ${roomName}` : vocabulary.roomLabel,
      icon: DoorOpenIcon,
      isDone: state === "IN_ROOM" || state === "IN_SERVICE",
    },
    { step: "IN_SERVICE" as const, label: "Em atendimento", icon: StethoscopeIcon, isDone: state === "IN_SERVICE" },
  ];

  return (
    <div className="mt-3 space-y-2 px-1">
      <div className="flex items-center justify-between">
        <p className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">Painel do dia</p>
        {state !== "WAITING" && (
          <Button
            type="button"
            variant="ghost"
            size="xs"
            disabled={isBusy}
            onClick={() => undoPresence.mutate({ appointmentId: appointment.id })}
            className="text-muted-foreground"
          >
            <Undo2Icon className="size-3.5" />
            Desfazer
          </Button>
        )}
      </div>
      <div className="grid grid-cols-3 gap-1.5">
        {steps.map(({ step, label, icon: Icon, isDone }) => (
          <button
            key={step}
            type="button"
            disabled={isBusy || isDone}
            onClick={() => mark(step)}
            className={cn(
              "flex h-14 flex-col items-center justify-center gap-1 rounded-lg border px-1 text-center text-xs font-medium transition disabled:cursor-default",
              isDone ? "border-transparent bg-info/15 text-info" : "bg-background hover:bg-muted",
            )}
          >
            <Icon className="size-4" />
            <span className="line-clamp-1">{label}</span>
          </button>
        ))}
      </div>
      {state === "WAITING" ? (
        <p className="text-xs text-muted-foreground">Aguardando chegada.</p>
      ) : (
        <p className="text-xs font-medium text-info">{describePresence(appointment, vocabulary.roomLabel)}</p>
      )}
    </div>
  );
}
