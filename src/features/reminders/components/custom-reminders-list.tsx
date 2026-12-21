"use client";

import { useState } from "react";
import dayjs from "dayjs";
import { toast } from "sonner";
import { BellPlusIcon, BellRingIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import {
  HubEmpty,
  HubHeader,
  HubPill,
  HubRow,
  HubSection,
  type HubTone,
} from "@/features/attendance-flows/components/hub/hub-list";
import {
  describeCustomReminderSchedule,
  type CustomReminderRecurrence,
} from "../lib/custom-reminder";
import {
  useCustomReminders,
  useSendReminderOccurrenceNow,
  useSetCustomReminderActive,
} from "../hooks/use-custom-reminders";
import {
  CustomReminderDialog,
  type EditableCustomReminder,
} from "./custom-reminder-dialog";

// Lembretes › Meus lembretes (spec 0188, RF-2).

type ReminderRow = NonNullable<
  ReturnType<typeof useCustomReminders>["data"]
>["reminders"][number];

function describeRecipients(reminder: ReminderRow): string {
  if (reminder.leadName) return `para ${reminder.leadName}`;
  const count = reminder.recipientPhones.length;
  return count === 1 ? "para 1 número" : `para ${count} números`;
}

function describeStatus(reminder: ReminderRow): {
  label: string;
  tone: HubTone;
} {
  const problem = reminder.problems[0];
  if (problem) {
    if (problem.status === "FAILED")
      return {
        label: `Falhou · ${problem.reason ?? "erro no envio"}`,
        tone: "destructive",
      };
    if (problem.status === "SENDING")
      return { label: "Travou no envio", tone: "warning" };
    return {
      label: `Atrasado · devia sair ${dayjs(problem.scheduledAt).format("DD/MM HH:mm")}`,
      tone: "warning",
    };
  }
  const round = reminder.lastRound;
  if (round.length > 0) {
    const at = dayjs(round[0].at).format("DD/MM HH:mm");
    if (round.some((occurrence) => occurrence.status === "READ"))
      return { label: `✓✓ Lida · ${at}`, tone: "success" };
    if (round.some((occurrence) => occurrence.status === "DELIVERED"))
      return { label: `✓✓ Entregue · ${at}`, tone: "success" };
    if (round.some((occurrence) => occurrence.status === "SENT"))
      return { label: `✓ Enviada · ${at}`, tone: "success" };
    const skipped = round.find((occurrence) => occurrence.status === "SKIPPED");
    if (skipped)
      return { label: `Não enviada · ${skipped.reason ?? at}`, tone: "muted" };
  }
  if (reminder.isActive && reminder.nextRemindAt)
    return {
      label: `Próximo ${dayjs(reminder.nextRemindAt).format("DD/MM HH:mm")}`,
      tone: "muted",
    };
  return { label: "Desligado", tone: "muted" };
}

function toEditable(reminder: ReminderRow): EditableCustomReminder {
  return {
    id: reminder.id,
    title: reminder.title,
    message: reminder.message,
    trackingId: reminder.trackingId,
    leadId: reminder.leadId,
    leadName: reminder.leadName,
    recipientPhones: reminder.recipientPhones,
    recurrenceType: reminder.recurrenceType as CustomReminderRecurrence,
    remindTime: reminder.remindTime,
    nextRemindAt: reminder.nextRemindAt,
    templateName: reminder.templateName,
    templateLanguage: reminder.templateLanguage,
    templateParams: reminder.templateParams,
  };
}

export function CustomRemindersList() {
  const { data, isLoading } = useCustomReminders();
  const setActive = useSetCustomReminderActive();
  const sendNow = useSendReminderOccurrenceNow();
  const [dialogState, setDialogState] = useState<{
    open: boolean;
    reminder: EditableCustomReminder | null;
  }>({ open: false, reminder: null });

  const reminders = data?.reminders ?? [];
  const active = reminders.filter((reminder) => reminder.isActive);
  const inactive = reminders.filter((reminder) => !reminder.isActive);

  const handleToggle = (reminder: ReminderRow, isActive: boolean) =>
    setActive.mutate(
      { reminderId: reminder.id, isActive },
      {
        onError: (error) =>
          toast.error(error.message || "Não foi possível alterar o lembrete"),
      },
    );

  const handleSendNow = (occurrenceId: string) =>
    sendNow.mutate(
      { occurrenceId },
      {
        onSuccess: (result) => {
          if (result.outcome === "sent") toast.success("Mensagem enviada");
          else if (result.outcome === "skipped")
            toast.warning(`Não enviada: ${result.reason}`);
          else if (result.outcome === "failed")
            toast.error(`Falhou: ${result.reason}`);
          else toast.info("Esta mensagem já tinha saído");
        },
        onError: (error) =>
          toast.error(error.message || "Não foi possível enviar"),
      },
    );

  const renderRow = (reminder: ReminderRow) => {
    const status = describeStatus(reminder);
    const schedule = describeCustomReminderSchedule({
      recurrenceType: reminder.recurrenceType as CustomReminderRecurrence,
      remindTime: reminder.remindTime,
      dayOfMonth: reminder.dayOfMonth,
      nextRemindAt: reminder.nextRemindAt,
    });
    const number = reminder.trackingName
      ? ` · pelo ${reminder.trackingName}${reminder.isOfficialNumber ? " (oficial)" : ""}`
      : "";
    const problem = reminder.problems[0];
    return (
      <HubRow
        key={reminder.id}
        icon={BellRingIcon}
        tone={reminder.isActive ? "info" : "muted"}
        title={
          <button
            type="button"
            className="truncate text-left hover:underline"
            onClick={() =>
              setDialogState({ open: true, reminder: toEditable(reminder) })
            }
          >
            {reminder.title}
          </button>
        }
        detail={`${schedule} · ${describeRecipients(reminder)}${number}`}
        trailing={
          <>
            <HubPill
              tone={status.tone}
              title={status.label}
              className="block max-w-[9rem] truncate xl:max-w-xs"
            >
              {status.label}
            </HubPill>
            {problem && (
              <Button
                size="sm"
                variant="outline"
                className="h-8 rounded-full"
                disabled={sendNow.isPending}
                onClick={() => handleSendNow(problem.id)}
              >
                Enviar agora
              </Button>
            )}
            <Switch
              checked={reminder.isActive}
              disabled={setActive.isPending}
              onCheckedChange={(checked) => handleToggle(reminder, checked)}
            />
          </>
        }
      />
    );
  };

  return (
    <>
      <HubHeader
        title="Meus lembretes"
        description="Mensagens que você programa para um cliente, para a equipe ou para qualquer número. Cada envio fica registrado: enviado, entregue, lido ou com falha."
        action={
          <Button
            className="rounded-full"
            onClick={() => setDialogState({ open: true, reminder: null })}
          >
            + Novo lembrete
          </Button>
        }
      />

      {isLoading ? (
        <div className="flex justify-center py-16">
          <Spinner />
        </div>
      ) : reminders.length === 0 ? (
        <HubEmpty
          icon={BellPlusIcon}
          title="Nenhum lembrete criado"
          description="Programe uma mensagem para a equipe, para um cliente ou para qualquer número, uma vez ou repetindo."
          action={
            <Button
              size="sm"
              className="mt-2 rounded-full"
              onClick={() => setDialogState({ open: true, reminder: null })}
            >
              Criar lembrete
            </Button>
          }
        />
      ) : (
        <div className="space-y-4">
          {active.length > 0 && (
            <HubSection title="Ligados" count={active.length}>
              {active.map(renderRow)}
            </HubSection>
          )}
          {inactive.length > 0 && (
            <HubSection title="Desligados" count={inactive.length}>
              {inactive.map(renderRow)}
            </HubSection>
          )}
        </div>
      )}

      <CustomReminderDialog
        open={dialogState.open}
        reminder={dialogState.reminder}
        onOpenChange={(open) =>
          setDialogState((current) => ({ ...current, open }))
        }
      />
    </>
  );
}
