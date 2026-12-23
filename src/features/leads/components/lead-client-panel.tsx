"use client";

import { useState } from "react";
import dayjs from "dayjs";
import Link from "next/link";
import { CalendarClockIcon, CheckIcon, ClipboardListIcon, ExternalLinkIcon, EyeIcon, FileTextIcon, SendIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import {
  useCommentOnClientJourney,
  useLeadClientPanel,
  useMoveClientJourneyStage,
  useStartClientJourney,
  useToggleClientJourneyItem,
} from "../hooks/use-lead-client-panel";
import { ClientJourneyItemEditor } from "./client-journey-item-editor";
import { ClientJourneyItemAttachButton, ClientJourneyItemFileList } from "./client-journey-item-files";

// Aba de acompanhamento do cliente (spec 0193): etapa, o que falta, conversa da equipe, agenda e documentos.

const currencyFormatter = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

function Section({ title, children, action }: { title: string; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <section className="space-y-2 rounded-xl border p-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">{title}</h3>
        {action}
      </div>
      {children}
    </section>
  );
}

export function LeadClientPanel({ leadId }: { leadId: string }) {
  const { panel, isLoading } = useLeadClientPanel(leadId);
  const startJourney = useStartClientJourney();
  const moveStage = useMoveClientJourneyStage();
  const toggleItem = useToggleClientJourneyItem();
  const comment = useCommentOnClientJourney();
  const [draft, setDraft] = useState("");

  if (isLoading) return <p className="p-4 text-sm text-muted-foreground">Carregando…</p>;
  if (!panel?.board) return <p className="p-4 text-sm text-muted-foreground">Este funil ainda não tem um quadro de acompanhamento.</p>;

  const { board, journey, labels } = panel;
  const stageIndex = journey ? board.stages.findIndex((stage) => stage.id === journey.currentStageId) : -1;
  const nextStage = stageIndex >= 0 ? board.stages[stageIndex + 1] : undefined;
  const items = journey?.groups.flatMap((group) => group.subActions) ?? [];
  const pendingCount = items.filter((item) => !item.isDone).length;
  const overdueCount = items.filter((item) => !item.isDone && item.finishDate && dayjs(item.finishDate).isBefore(dayjs())).length;
  const nextAppointment = panel.appointments[0];

  const sendComment = () => {
    const body = draft.trim();
    if (!body) return;
    comment.mutate({ leadId, body }, { onSuccess: () => setDraft("") });
  };

  return (
    <div className="space-y-3 p-1">
      <Section
        title={labels.stageLabel}
        action={
          journey && (
            <Button asChild variant="ghost" size="xs" className="text-muted-foreground">
              <Link href={`/workspaces/${journey.workspaceId}`}>
                {board.name}
                <ExternalLinkIcon className="size-3.5" />
              </Link>
            </Button>
          )
        }
      >
        <div className="flex flex-wrap gap-1.5">
          {board.stages.map((stage, index) => {
            const isCurrent = journey?.currentStageId === stage.id;
            const isPast = stageIndex >= 0 && index < stageIndex;
            return (
              <button
                key={stage.id}
                type="button"
                disabled={!journey || isCurrent || moveStage.isPending}
                onClick={() => moveStage.mutate({ leadId, stageId: stage.id })}
                className={cn(
                  "flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs transition disabled:cursor-default",
                  isCurrent && "border-transparent bg-primary text-primary-foreground",
                  isPast && "text-muted-foreground",
                  !isCurrent && journey && "hover:bg-muted",
                )}
              >
                {isPast && <CheckIcon className="size-3" />}
                {stage.name}
              </button>
            );
          })}
        </div>
        {journey ? (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-muted-foreground">
              {pendingCount === 0 ? "Nada pendente" : `Faltam ${pendingCount} ${pendingCount === 1 ? "item" : "itens"}`}
              {overdueCount > 0 && <span className="text-destructive"> · {overdueCount} vencido{overdueCount > 1 ? "s" : ""}</span>}
              {nextAppointment && ` · próximo atendimento ${dayjs(nextAppointment.startsAt).format("DD/MM HH:mm")}`}
            </p>
            {nextStage && (
              <Button size="sm" className="rounded-full" disabled={moveStage.isPending} onClick={() => moveStage.mutate({ leadId, stageId: nextStage.id })}>
                Avançar para {nextStage.name}
              </Button>
            )}
          </div>
        ) : (
          <Button className="rounded-full" disabled={startJourney.isPending} onClick={() => startJourney.mutate({ leadId })}>
            Iniciar {labels.panelLabel.toLowerCase()}
          </Button>
        )}
      </Section>

      {journey && (
        <Section title="O que falta">
          {journey.groups.length === 0 && <p className="text-sm text-muted-foreground">Nenhum item nesta {labels.stageLabel.toLowerCase()}.</p>}
          {journey.groups.map((group) => (
            <div key={group.id} className="space-y-1">
              <Link
                href={`/workspaces/${journey.workspaceId}?actionId=${journey.actionId}`}
                className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
              >
                {group.name}
                <ExternalLinkIcon className="size-3" />
              </Link>
              {group.subActions.map((item) => {
                const isOverdue = !item.isDone && item.finishDate && dayjs(item.finishDate).isBefore(dayjs());
                return (
                  <div key={item.id} className="group rounded-md px-1 py-1 hover:bg-muted/50">
                    <div className="flex items-center gap-2">
                    <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2">
                      <Checkbox
                        checked={item.isDone}
                        disabled={toggleItem.isPending}
                        onCheckedChange={(checked) => toggleItem.mutate({ subActionId: item.id, isDone: checked === true })}
                      />
                      <span className={cn("min-w-0 flex-1 truncate text-sm", item.isDone && "text-muted-foreground line-through")}>{item.title}</span>
                    </label>
                    {item.isClientVisible && <EyeIcon className="size-3.5 shrink-0 text-muted-foreground" aria-label="Aparece no link do cliente" />}
                    {item.completedByFormId && <ClipboardListIcon className="size-3.5 shrink-0 text-muted-foreground" aria-label="Concluído por formulário" />}
                    {item.responsibles.length > 0 && (
                      <span className="shrink-0 text-[11px] text-muted-foreground">{item.responsibles.map((responsible) => responsible.user.name.split(" ")[0]).join(", ")}</span>
                    )}
                    {item.finishDate && (
                      <span className={cn("shrink-0 text-[11px] tabular-nums", isOverdue ? "font-semibold text-destructive" : "text-muted-foreground")}>
                        {dayjs(item.finishDate).format("DD/MM")}
                      </span>
                    )}
                    <span className="flex shrink-0 items-center lg:opacity-0 lg:transition-opacity lg:group-hover:opacity-100 lg:focus-within:opacity-100">
                      <ClientJourneyItemAttachButton leadId={leadId} subActionId={item.id} />
                      {journey.canEditItems && <ClientJourneyItemEditor leadId={leadId} item={item} members={journey.members} />}
                    </span>
                    </div>
                    <ClientJourneyItemFileList files={item.files} />
                  </div>
                );
              })}
            </div>
          ))}
        </Section>
      )}

      {journey && (
        <Section title="Conversa da equipe">
          <div className="max-h-72 space-y-2 overflow-y-auto">
            {journey.messages.length === 0 && <p className="text-sm text-muted-foreground">Nenhuma mensagem ainda.</p>}
            {journey.messages.map((message) => (
              <div key={message.id} className="rounded-lg bg-muted/50 px-2.5 py-1.5">
                <p className="text-[11px] text-muted-foreground">
                  <span className="font-medium text-foreground">{message.sender?.name ?? message.senderName ?? "Equipe"}</span> ·{" "}
                  {dayjs(message.createdAt).format("DD/MM HH:mm")}
                </p>
                <p className="whitespace-pre-wrap text-sm">{message.body ?? message.fileName ?? "Anexo"}</p>
              </div>
            ))}
          </div>
          <div className="flex items-end gap-2">
            <Textarea
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              placeholder="Escreva para a equipe (todos do card recebem aviso)"
              rows={2}
              maxLength={4000}
              onKeyDown={(event) => {
                if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) sendComment();
              }}
            />
            <Button size="icon" className="shrink-0 rounded-full" disabled={comment.isPending || !draft.trim()} onClick={sendComment} aria-label="Enviar">
              <SendIcon className="size-4" />
            </Button>
          </div>
        </Section>
      )}

      <div className="grid gap-3 md:grid-cols-2">
        <Section title="Agenda">
          {panel.appointments.length === 0 && <p className="text-sm text-muted-foreground">Nenhum agendamento futuro.</p>}
          {panel.appointments.map((appointment) => (
            <p key={appointment.id} className="flex items-center gap-1.5 text-sm">
              <CalendarClockIcon className="size-4 text-muted-foreground" />
              {dayjs(appointment.startsAt).format("DD/MM HH:mm")} · {appointment.agenda.name}
              {appointment.room && ` · ${appointment.room.name}`}
            </p>
          ))}
          {panel.lastOutcome && (
            <p className="text-xs text-muted-foreground">
              Último desfecho ({dayjs(panel.lastOutcome.startsAt).format("DD/MM")}, {panel.lastOutcome.agenda.name}):{" "}
              {panel.lastOutcome.isDischarge
                ? "alta"
                : panel.lastOutcome.nextReturnAt
                  ? `retorno em ${dayjs(panel.lastOutcome.nextReturnAt).format("DD/MM")}${panel.lastOutcome.nextReturnAgenda ? ` com ${panel.lastOutcome.nextReturnAgenda.name}` : ""}`
                  : "sem retorno"}
              {panel.lastOutcome.outcomeNote && ` · ${panel.lastOutcome.outcomeNote}`}
            </p>
          )}
        </Section>

        <Section title="Propostas e contratos">
          {panel.proposals.length === 0 && panel.contracts.length === 0 && <p className="text-sm text-muted-foreground">Nenhum documento.</p>}
          {panel.proposals.map((proposal) => (
            <p key={proposal.id} className="flex items-center gap-1.5 text-sm">
              <FileTextIcon className="size-4 text-muted-foreground" />
              Proposta nº {proposal.number} · {proposal.title} · <span className="text-muted-foreground">{proposal.status.toLowerCase().replaceAll("_", " ")}</span>
            </p>
          ))}
          {panel.contracts.map((contract) => (
            <p key={contract.id} className="flex items-center gap-1.5 text-sm">
              <FileTextIcon className="size-4 text-muted-foreground" />
              Contrato nº {contract.number}
              {contract.value != null && ` · ${currencyFormatter.format(contract.value)}`} ·{" "}
              <span className="text-muted-foreground">{contract.status.toLowerCase().replaceAll("_", " ")}</span>
            </p>
          ))}
        </Section>
      </div>
    </div>
  );
}
