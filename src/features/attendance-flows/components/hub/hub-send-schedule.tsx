"use client";

import { useState, type ComponentType } from "react";
import Link from "next/link";
import dayjs from "dayjs";
import { toast } from "sonner";
import { AlarmClockIcon, BellRingIcon, CalendarDaysIcon, CalendarCheck2Icon, CircleDollarSignIcon, MessageSquareTextIcon } from "lucide-react";
import { useSendReminderOccurrenceNow } from "@/features/reminders/hooks/use-custom-reminders";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";
import {
  useSendSchedule,
  useSendScheduledAgendaMessageNow,
  type SendScheduleScope,
} from "../../hooks/use-attendance-hub";
import { HubEmpty, HubHeader, HubPill, HubRow, HubSection, type HubTone } from "./hub-list";

// Lembretes › Agenda de envios (spec 0187): tudo que sai para o cliente, de todos os sistemas, numa lista só.

type SendSource = "agenda" | "followUp" | "chat" | "reminder" | "payment";
type SendStatus = "scheduled" | "sending" | "sent" | "delivered" | "read" | "failed" | "skipped";

const SCOPES: { value: SendScheduleScope; label: string }[] = [
  { value: "today", label: "Hoje" },
  { value: "next7", label: "Próximos 7 dias" },
  { value: "sent", label: "Já enviados" },
  { value: "failed", label: "Com falha" },
];

const SOURCE_VIEW: Record<SendSource, { label: string; icon: ComponentType<{ className?: string }>; tone: HubTone }> = {
  agenda: { label: "Agenda", icon: CalendarCheck2Icon, tone: "info" },
  followUp: { label: "Retornos", icon: AlarmClockIcon, tone: "warning" },
  chat: { label: "Chat", icon: MessageSquareTextIcon, tone: "muted" },
  reminder: { label: "Meus lembretes", icon: BellRingIcon, tone: "info" },
  payment: { label: "Cobranças", icon: CircleDollarSignIcon, tone: "success" },
};

const STATUS_VIEW: Record<SendStatus, { label: string; tone: HubTone }> = {
  scheduled: { label: "Programada", tone: "muted" },
  sending: { label: "Enviando", tone: "info" },
  sent: { label: "✓ Enviada", tone: "success" },
  delivered: { label: "✓✓ Entregue", tone: "success" },
  read: { label: "✓✓ Lida", tone: "success" },
  failed: { label: "Falhou", tone: "destructive" },
  skipped: { label: "Não enviada", tone: "muted" },
};

const EMPTY_TEXT: Record<SendScheduleScope, string> = {
  today: "Nada programado para hoje.",
  next7: "Nada programado para os próximos 7 dias.",
  sent: "Nenhum envio nos últimos 7 dias.",
  failed: "Nenhuma falha nos últimos 7 dias.",
};

export function HubSendSchedule({ fixedSource }: { fixedSource?: SendSource }) {
  const [scope, setScope] = useState<SendScheduleScope>("today");
  const [sourceFilter, setSourceFilter] = useState<SendSource | "all">(fixedSource ?? "all");
  const { data, isLoading } = useSendSchedule(scope);
  const sendNow = useSendScheduledAgendaMessageNow();
  const sendReminderNow = useSendReminderOccurrenceNow();

  const allItems = data?.items ?? [];
  const items = sourceFilter === "all" ? allItems : allItems.filter((item) => item.source === sourceFilter);
  const sources = (Object.keys(SOURCE_VIEW) as SendSource[]).filter((source) => source !== "payment" || data?.canSeePayments);
  const failedCount = allItems.filter((item) => item.status === "failed").length;

  const showSendResult = (result: { outcome: string; reason?: string | null }) => {
    if (result.outcome === "sent") toast.success("Mensagem enviada");
    else if (result.outcome === "skipped") toast.warning(`Não enviada: ${result.reason ?? "regra da mensagem"}`);
    else if (result.outcome === "failed") toast.error(`Falhou: ${result.reason ?? "erro no envio"}`);
    else toast.info("Esta mensagem já tinha saído");
  };
  const showSendError = (error: Error) => toast.error(error.message || "Não foi possível enviar");

  const handleSendNow = (item: { appointmentMessageId: string | null; reminderOccurrenceId?: string | null }) => {
    if (item.reminderOccurrenceId) {
      sendReminderNow.mutate({ occurrenceId: item.reminderOccurrenceId }, { onSuccess: showSendResult, onError: showSendError });
    } else if (item.appointmentMessageId) {
      sendNow.mutate({ appointmentMessageId: item.appointmentMessageId }, { onSuccess: showSendResult, onError: showSendError });
    }
  };

  return (
    <>
      {fixedSource === "payment" ? (
        <HubHeader
          title="Cobranças"
          description="O que a régua de cobrança do Financeiro mandou e vai mandar. As regras e o “Enviar cobrança agora” continuam no Financeiro."
          action={
            <Button asChild variant="outline" size="sm" className="rounded-full">
              <Link href="/payment?tab=charges">Abrir régua no Financeiro</Link>
            </Button>
          }
        />
      ) : (
        <HubHeader
          title="Agenda de envios"
          description="Tudo que sai sozinho para os seus clientes e para a equipe: seus lembretes, mensagens da agenda, retornos do lead, lembretes do chat e cobranças."
        />
      )}

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <nav className="inline-flex items-center gap-1 rounded-full border bg-card p-1">
          {SCOPES.map((option) => (
            <button
              key={option.value}
              type="button"
              onClick={() => setScope(option.value)}
              className={cn(
                "h-8 rounded-full px-3 text-xs font-medium transition-colors",
                scope === option.value ? "bg-muted text-foreground" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {option.label}
              {option.value === "failed" && scope !== "failed" && failedCount > 0 && scope === "today" && (
                <span className="ml-1.5 text-destructive">{failedCount}</span>
              )}
            </button>
          ))}
        </nav>
        {!fixedSource && (
          <div className="flex flex-wrap gap-1.5">
            {(["all", ...sources] as const).map((source) => (
              <button
                key={source}
                type="button"
                onClick={() => setSourceFilter(source)}
                className={cn(
                  "h-8 rounded-full border px-3 text-xs transition-colors",
                  sourceFilter === source ? "border-foreground text-foreground" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {source === "all" ? "Todos" : SOURCE_VIEW[source].label}
              </button>
            ))}
          </div>
        )}
      </div>

      {isLoading ? (
        <div className="flex justify-center py-16">
          <Spinner />
        </div>
      ) : items.length === 0 ? (
        <HubEmpty icon={CalendarDaysIcon} title={EMPTY_TEXT[scope]} description="Quando um sistema programar um envio para um cliente, ele aparece aqui." />
      ) : (
        <HubSection title={SCOPES.find((option) => option.value === scope)?.label ?? ""} count={items.length}>
          {items.map((item) => {
            const source = SOURCE_VIEW[item.source as SendSource];
            const status = STATUS_VIEW[item.status as SendStatus];
            const canSendNow =
              Boolean(item.appointmentMessageId || item.reminderOccurrenceId) && (item.status === "scheduled" || item.status === "failed");
            const when = dayjs(item.at);
            return (
              <HubRow
                key={item.key}
                icon={source.icon}
                tone={source.tone}
                title={`${item.clientName} · ${item.title}`}
                detail={`${scope === "today" ? when.format("HH:mm") : when.format("DD/MM HH:mm")} · ${source.label}${item.detail ? ` · ${item.detail}` : ""}`}
                trailing={
                  <>
                    <HubPill tone={status.tone}>{status.label}</HubPill>
                    {canSendNow ? (
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-8 rounded-full"
                        disabled={sendNow.isPending || sendReminderNow.isPending}
                        onClick={() => handleSendNow(item)}
                      >
                        Enviar agora
                      </Button>
                    ) : item.leadId ? (
                      <Button asChild size="sm" variant="ghost" className="h-8 rounded-full">
                        <Link href={`/contatos/${item.leadId}`}>Abrir lead</Link>
                      </Button>
                    ) : null}
                  </>
                }
              />
            );
          })}
        </HubSection>
      )}
    </>
  );
}
