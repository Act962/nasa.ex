"use client";

import { useState } from "react";
import dayjs from "dayjs";
import { toast } from "sonner";
import { MailIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";
import { GUIDE_ANCHORS } from "@/features/astro-guides/lib/anchors";
import type { AppointmentMessageStatus } from "@/generated/prisma/enums";
import { APPOINTMENT_MESSAGE_STATUS_LABELS, CLIENT_MESSAGE_DEFINITIONS, isAppointmentMessageOverdue } from "../lib/client-messages";
import { useAppointmentMessages, useAppointmentMessagesPages, useSendAppointmentMessageNow } from "../hooks/use-agenda-client-messages";

// Acompanhar as mensagens ao cliente (spec 0185, RF-11 e RF-12): botão da tela da Agenda e lista do agendamento.

type Scope = "today" | "upcoming" | "failed";

const SCOPE_TABS: { value: Scope; label: string }[] = [
  { value: "today", label: "Hoje" },
  { value: "upcoming", label: "Próximos dias" },
  { value: "failed", label: "Com problema" },
];

const STATUS_CLASSES: Record<AppointmentMessageStatus, string> = {
  SCHEDULED: "border-info/30 bg-info/15 text-info",
  SENDING: "border-info/30 bg-info/15 text-info",
  SENT: "border-border bg-muted text-muted-foreground",
  DELIVERED: "border-success/30 bg-success/15 text-success",
  READ: "border-success/30 bg-success/15 text-success",
  FAILED: "border-destructive/30 bg-destructive/15 text-destructive",
  SKIPPED: "border-border bg-muted text-muted-foreground",
};

type MessageItem = NonNullable<ReturnType<typeof useAppointmentMessages>["data"]>["items"][number];

const OVERDUE_CLASSES = "border-warning/30 bg-warning/15 text-warning";

function StatusBadge({ item }: { item: MessageItem }) {
  const isOverdue = isAppointmentMessageOverdue(item);
  return (
    <span className={cn("inline-flex shrink-0 items-center rounded-full border px-2 py-0.5 text-[11px]", isOverdue ? OVERDUE_CLASSES : STATUS_CLASSES[item.status])}>
      {isOverdue ? "Atrasada" : APPOINTMENT_MESSAGE_STATUS_LABELS[item.status]}
    </span>
  );
}

const formatMoment = (value: Date | string) => dayjs(value).format(dayjs(value).isSame(dayjs(), "day") ? "HH:mm" : "DD/MM HH:mm");

/** Quando saiu, chegou e foi lida; ou quando está programada para sair. */
function describeTimeline(item: MessageItem): string {
  if (item.status === "SCHEDULED" || item.status === "SENDING") {
    return isAppointmentMessageOverdue(item) ? `Devia ter saído ${formatMoment(item.scheduledFor)}` : `Sai ${formatMoment(item.scheduledFor)}`;
  }
  const moments = [
    item.sentAt && `enviada ${formatMoment(item.sentAt)}`,
    item.deliveredAt && `entregue ${formatMoment(item.deliveredAt)}`,
    item.readAt && `lida ${formatMoment(item.readAt)}`,
  ].filter(Boolean);
  return moments.join(" · ");
}

function describeItem(item: MessageItem, isAppointmentView: boolean): string {
  const label = CLIENT_MESSAGE_DEFINITIONS[item.kind].label;
  if (item.reason && (item.status === "FAILED" || item.status === "SKIPPED")) return `${label} · ${item.reason}`;
  if (isAppointmentView) return label;
  return `${label} · ${item.appointment.agenda.name} · horário ${dayjs(item.appointment.startsAt).format("DD/MM HH:mm")}`;
}

function SendNowButton({ item }: { item: MessageItem }) {
  const sendNow = useSendAppointmentMessageNow();
  const isFailed = item.status === "FAILED";
  const isStuck = item.status === "SENDING" && isAppointmentMessageOverdue(item);
  if (!isFailed && !isStuck && item.status !== "SCHEDULED") return null;
  return (
    <Button
      size="sm"
      variant="outline"
      className="h-7 shrink-0 px-2 text-xs"
      disabled={sendNow.isPending}
      onClick={() =>
        sendNow.mutate(
          { appointmentMessageId: item.id },
          {
            onSuccess: (result) => {
              if (result.outcome === "sent") toast.success("Mensagem enviada");
              else if (result.outcome === "skipped") toast.warning(`Não enviada: ${result.reason ?? "regra da mensagem"}`);
              else if (result.outcome === "failed") toast.error(`Falhou: ${result.reason ?? "erro no envio"}`);
              else toast.info("Esta mensagem já tinha saído");
            },
            onError: (error) => toast.error(error.message || "Não foi possível enviar"),
          },
        )
      }
    >
      {sendNow.isPending ? <Spinner className="size-3" /> : isFailed ? "Reenviar" : "Enviar agora"}
    </Button>
  );
}

function MessageRow({ item, isAppointmentView }: { item: MessageItem; isAppointmentView: boolean }) {
  const sendTime = item.sentAt ?? item.scheduledFor;
  const timeline = describeTimeline(item);
  return (
    <li className="flex items-center gap-3 border-b px-4 py-2.5 last:border-b-0">
      <span className="w-14 shrink-0 text-xs tabular-nums text-muted-foreground">
        {dayjs(sendTime).format(dayjs(sendTime).isSame(dayjs(), "day") ? "HH:mm" : "DD/MM")}
      </span>
      <div className="min-w-0 flex-1">
        {!isAppointmentView && <p className="truncate text-sm font-medium">{item.appointment.lead?.name ?? "Cliente"}</p>}
        <p className={cn("text-xs text-muted-foreground", isAppointmentView && "text-sm text-foreground")}>{describeItem(item, isAppointmentView)}</p>
        {timeline && <p className="text-[11px] text-muted-foreground">{timeline}</p>}
      </div>
      <StatusBadge item={item} />
      <SendNowButton item={item} />
    </li>
  );
}

function MessageList({ items, isAppointmentView, emptyText }: { items: MessageItem[]; isAppointmentView: boolean; emptyText: string }) {
  if (items.length === 0) return <p className="px-4 py-6 text-center text-sm text-muted-foreground">{emptyText}</p>;
  return (
    <ul>
      {items.map((item) => (
        <MessageRow key={item.id} item={item} isAppointmentView={isAppointmentView} />
      ))}
    </ul>
  );
}

export function AgendaMessagesButton() {
  const [isOpen, setIsOpen] = useState(false);
  const [scope, setScope] = useState<Scope>("today");
  const badgeQuery = useAppointmentMessages({ scope: "today" });
  const listQuery = useAppointmentMessagesPages(scope, { enabled: isOpen });
  const failedTodayCount = badgeQuery.data?.failedTodayCount ?? 0;
  const items = listQuery.data?.pages.flatMap((page) => page.items) ?? [];

  return (
    <Sheet open={isOpen} onOpenChange={setIsOpen}>
      <SheetTrigger asChild>
        <Button variant="outline" size="sm" className="h-9 gap-1.5 rounded-full max-sm:h-8 max-sm:min-w-8 max-sm:px-2" data-guide={GUIDE_ANCHORS.agendaMessagesButton.id}>
          <MailIcon className="size-4" />
          <span className="max-sm:hidden">Mensagens</span>
          {failedTodayCount > 0 && (
            <span className="rounded-full bg-destructive px-1.5 text-[10px] font-semibold text-destructive-foreground" aria-label={`${failedTodayCount} com problema`}>
              {failedTodayCount}
            </span>
          )}
        </Button>
      </SheetTrigger>
      <SheetContent className="flex flex-col gap-0 p-0 sm:max-w-md">
        <SheetHeader className="border-b">
          <SheetTitle>Mensagens ao cliente</SheetTitle>
          <div className="flex gap-1.5 pt-2">
            {SCOPE_TABS.map((tab) => (
              <Button
                key={tab.value}
                size="sm"
                variant={scope === tab.value ? "default" : "outline"}
                className="h-7 rounded-full px-3 text-xs"
                onClick={() => setScope(tab.value)}
              >
                {tab.label}
              </Button>
            ))}
          </div>
        </SheetHeader>
        <div className="flex-1 overflow-y-auto">
          {listQuery.isLoading ? (
            <div className="flex justify-center py-10">
              <Spinner />
            </div>
          ) : (
<>
            <MessageList
              items={items}
              isAppointmentView={false}
              emptyText={scope === "failed" ? "Nenhuma mensagem com falha ou atrasada." : "Nenhuma mensagem neste período. Ligue as mensagens na configuração de cada agenda."}
            />
              {listQuery.hasNextPage && (
                <div className="flex justify-center py-3">
                  <Button size="sm" variant="ghost" disabled={listQuery.isFetchingNextPage} onClick={() => listQuery.fetchNextPage()}>
                    {listQuery.isFetchingNextPage ? <Spinner className="size-3" /> : "Carregar mais"}
                  </Button>
                </div>
              )}
            </>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}

export function AppointmentMessagesSection({ appointmentId }: { appointmentId: string }) {
  const { data, isLoading } = useAppointmentMessages({ appointmentId });
  const items = data?.items ?? [];
  if (isLoading || items.length === 0) return null;
  return (
    <div className="mt-4 space-y-2 border-t px-1 pt-4">
      <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Mensagens ao cliente</p>
      <div className="rounded-lg border">
        <MessageList items={items} isAppointmentView emptyText="" />
      </div>
    </div>
  );
}
