"use client";

import { useState } from "react";
import dayjs from "dayjs";
import Link from "next/link";
import { CalendarPlusIcon, FileDownIcon, MessageCircleIcon, UserIcon, XIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { useDismissReschedule, useRescheduleList, type ReschedulePeriodDays } from "../hooks/use-agenda-reschedule";
import { downloadReschedulePdf, RESCHEDULE_REASON_LABELS } from "../lib/reschedule-pdf";

// Lista "A reagendar" (spec 0192, RF-10 a RF-15): a paciente sai sozinha quando é agendada de novo.

const PERIODS: ReschedulePeriodDays[] = [7, 30, 60, 90];
const DISMISS_OPTIONS = [
  { value: "NOT_INTERESTED", label: "Não tem interesse" },
  { value: "TREATMENT_FINISHED", label: "Tratamento encerrado" },
  { value: "OTHER", label: "Outro motivo" },
] as const;
const REASON_CLASS: Record<keyof typeof RESCHEDULE_REASON_LABELS, string> = {
  RETURN_DUE: "bg-info/15 text-info",
  NO_SHOW: "bg-destructive/15 text-destructive",
  CANCELLED: "bg-warning/20 text-warning",
  NO_NEXT: "bg-muted text-muted-foreground",
};

interface RescheduleListSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  organizationName: string;
  onSchedule: (item: { agendaId: string; name: string; phone: string | null; suggestedDate: Date | null }) => void;
}

export function RescheduleListSheet({ open, onOpenChange, organizationName, onSchedule }: RescheduleListSheetProps) {
  const [periodDays, setPeriodDays] = useState<ReschedulePeriodDays>(30);
  const { items, isLoading, isFetching } = useRescheduleList({ periodDays, enabled: open });
  const dismiss = useDismissReschedule();

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="flex w-full flex-col gap-0 sm:max-w-lg">
        <SheetHeader>
          <SheetTitle>A reagendar</SheetTitle>
          <SheetDescription>Quem precisa de um próximo horário. Sai da lista sozinho quando for agendado de novo.</SheetDescription>
        </SheetHeader>

        <div className="flex flex-wrap items-center gap-2 px-4 pb-3">
          <div className="flex rounded-full bg-muted p-0.5 text-xs">
            {PERIODS.map((days) => (
              <button
                key={days}
                type="button"
                onClick={() => setPeriodDays(days)}
                aria-pressed={periodDays === days}
                className={cn(
                  "rounded-full px-3 py-1 font-medium transition",
                  periodDays === days ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {days} dias
              </button>
            ))}
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="ml-auto rounded-full"
            disabled={isLoading || items.length === 0}
            onClick={() => downloadReschedulePdf(items, organizationName)}
          >
            <FileDownIcon className="size-4" />
            PDF
          </Button>
        </div>

        <div className={cn("min-h-0 flex-1 space-y-2 overflow-y-auto px-4 pb-4", isFetching && "opacity-70")}>
          {isLoading && <p className="text-sm text-muted-foreground">Carregando…</p>}
          {!isLoading && items.length === 0 && <p className="text-sm text-muted-foreground">Ninguém a reagendar no período.</p>}
          {items.map((item) => (
            <div key={item.appointmentId} className="space-y-2 rounded-lg border p-3">
              <div className="flex items-start gap-2">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold">{item.lead.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {item.agenda.name}
                    {item.fromAgendaName && ` · indicado por ${item.fromAgendaName}`}
                    {` · ${dayjs(item.happenedAt).format("DD/MM")}`}
                  </p>
                </div>
                <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium", REASON_CLASS[item.reason])}>
                  {RESCHEDULE_REASON_LABELS[item.reason]}
                </span>
              </div>
              {(item.suggestedDate || item.note) && (
                <p className="text-xs text-muted-foreground">
                  {item.suggestedDate && `Retorno sugerido: ${dayjs(item.suggestedDate).format("DD/MM/YYYY")}`}
                  {item.suggestedDate && item.note && " · "}
                  {item.note}
                </p>
              )}
              <div className="flex flex-wrap gap-1.5">
                <Button
                  type="button"
                  size="xs"
                  className="rounded-full"
                  onClick={() =>
                    onSchedule({
                      agendaId: item.agenda.id,
                      name: item.lead.name,
                      phone: item.lead.phone,
                      suggestedDate: item.suggestedDate ? new Date(item.suggestedDate) : null,
                    })
                  }
                >
                  <CalendarPlusIcon className="size-3.5" />
                  Agendar
                </Button>
                {item.conversationId && (
                  <Button asChild type="button" size="xs" variant="outline" className="rounded-full">
                    <Link href={`/tracking-chat/${item.conversationId}`}>
                      <MessageCircleIcon className="size-3.5" />
                      Conversa
                    </Link>
                  </Button>
                )}
                <Button asChild type="button" size="xs" variant="outline" className="rounded-full">
                  <Link href={`/contatos/${item.lead.id}?tab=client-panel`}>
                    <UserIcon className="size-3.5" />
                    Ficha
                  </Link>
                </Button>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button type="button" size="xs" variant="ghost" className="rounded-full text-muted-foreground" disabled={dismiss.isPending}>
                      <XIcon className="size-3.5" />
                      Tirar da lista
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    {DISMISS_OPTIONS.map((option) => (
                      <DropdownMenuItem key={option.value} onClick={() => dismiss.mutate({ appointmentId: item.appointmentId, reason: option.value })}>
                        {option.label}
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            </div>
          ))}
        </div>
      </SheetContent>
    </Sheet>
  );
}
