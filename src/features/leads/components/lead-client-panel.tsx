"use client";

import { useState } from "react";
import dayjs from "dayjs";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { CalendarClockIcon, CheckIcon, ChevronRightIcon, ExternalLinkIcon, FileTextIcon, SendIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { ViewActionModal } from "@/features/actions/components/view-action-modal";
import { cn } from "@/lib/utils";
import {
  useCommentOnClientJourney,
  useLeadClientPanel,
  useMoveClientJourneyStage,
  useRefreshLeadClientPanel,
} from "../hooks/use-lead-client-panel";
import { CLIENT_JOURNEY_PARAM } from "../lib/client-journey-include";
import { StartClientJourneyButton } from "./start-client-journey-button";
import { ClientPanelItem, hasItemDetails } from "./client-panel-item";

// Aba de acompanhamento do cliente (spec 0193): etapa, o que falta, conversa da equipe, agenda e documentos.

const currencyFormatter = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

function toggleId(ids: ReadonlySet<string>, id: string): ReadonlySet<string> {
  const next = new Set(ids);
  if (!next.delete(id)) next.add(id);
  return next;
}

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
  const searchParams = useSearchParams();
  const [selectedJourneyId, setSelectedJourneyId] = useState<string | null>(searchParams.get(CLIENT_JOURNEY_PARAM));
  const { panel, isLoading } = useLeadClientPanel(leadId, selectedJourneyId);
  const moveStage = useMoveClientJourneyStage();
  const comment = useCommentOnClientJourney();
  const refreshPanel = useRefreshLeadClientPanel();
  const [draft, setDraft] = useState("");
  const [isCardOpen, setIsCardOpen] = useState(false);
  const [openItemIds, setOpenItemIds] = useState<ReadonlySet<string>>(new Set());
  const [closedGroupIds, setClosedGroupIds] = useState<ReadonlySet<string>>(new Set());

  if (isLoading) return <p className="p-4 text-sm text-muted-foreground">Carregando…</p>;
  if (!panel) return <p className="p-4 text-sm text-muted-foreground">Não foi possível abrir o acompanhamento.</p>;

  const { journey, labels, journeys } = panel;
  const board = panel.board ?? { id: "", name: "", stages: [] };
  const stageIndex = journey ? board.stages.findIndex((stage) => stage.id === journey.currentStageId) : -1;
  const nextStage = stageIndex >= 0 ? board.stages[stageIndex + 1] : undefined;
  const items = journey?.groups.flatMap((group) => group.subActions) ?? [];
  const detailedItemIds = items.filter(hasItemDetails).map((item) => item.id);
  const pendingCount = items.filter((item) => !item.isDone).length;
  const overdueCount = items.filter((item) => !item.isDone && item.finishDate && dayjs(item.finishDate).isBefore(dayjs())).length;
  const nextAppointment = panel.appointments[0];

  const sendComment = () => {
    const body = draft.trim();
    if (!body) return;
    if (!journey) return;
    comment.mutate({ leadId, workspaceId: journey.workspaceId, body }, { onSuccess: () => setDraft("") });
  };

  return (
    <div className="space-y-3 p-1 pb-6 sm:h-full sm:overflow-y-auto">
      {journeys.active.length > 0 && (journeys.active.length > 1 || journeys.available.length > 0) && (
        <div className="flex flex-wrap items-center gap-1.5">
          {journeys.active.length > 1 &&
            journeys.active.map((option) => (
              <button
                key={option.id}
                type="button"
                aria-pressed={option.id === board.id}
                onClick={() => setSelectedJourneyId(option.id)}
                className={cn("rounded-full border px-3 py-1 text-xs transition", option.id === board.id ? "border-foreground/40 bg-muted font-medium" : "text-muted-foreground hover:bg-muted")}
              >
                {option.name}
              </button>
            ))}
          <StartClientJourneyButton leadId={leadId} available={journeys.available} label="Outra jornada" variant="outline" onStarted={setSelectedJourneyId} />
        </div>
      )}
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
                onClick={() => moveStage.mutate({ leadId, workspaceId: board.id, stageId: stage.id })}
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
              <Button size="sm" className="rounded-full" disabled={moveStage.isPending} onClick={() => moveStage.mutate({ leadId, workspaceId: board.id, stageId: nextStage.id })}>
                Avançar para {nextStage.name}
              </Button>
            )}
          </div>
        ) : (
          <StartClientJourneyButton
            leadId={leadId}
            available={journeys.available}
           
            label={`Iniciar ${labels.panelLabel.toLowerCase()}`}
            onStarted={setSelectedJourneyId}
          />
        )}
      </Section>

      {journey && (
        <Section
          title="O que falta"
          action={
            <div className="flex items-center gap-1">
              {(openItemIds.size > 0 || detailedItemIds.length > 0) && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="text-muted-foreground"
                  onClick={() => setOpenItemIds(openItemIds.size > 0 ? new Set() : new Set(detailedItemIds))}
                >
                  {openItemIds.size > 0 ? "Ocultar detalhes" : "Mostrar detalhes"}
                </Button>
              )}
              <Button type="button" variant="outline" size="sm" onClick={() => setIsCardOpen(true)}>
                Abrir card
              </Button>
            </div>
          }
        >
          {journey.groups.length === 0 && <p className="text-sm text-muted-foreground">Nenhum item nesta {labels.stageLabel.toLowerCase()}.</p>}
          {journey.groups.map((group) => {
            const isClosed = closedGroupIds.has(group.id);
            return (
              <div key={group.id}>
                <div className="flex items-center gap-1 text-xs font-medium text-muted-foreground">
                  <button
                    type="button"
                    aria-expanded={!isClosed}
                    onClick={() => setClosedGroupIds((current) => toggleId(current, group.id))}
                    className="flex min-w-0 items-center gap-1.5 py-1.5 hover:text-foreground"
                  >
                    <ChevronRightIcon className={cn("size-3.5 shrink-0 transition-transform", !isClosed && "rotate-90")} />
                    <span className="truncate">{group.name}</span>
                    <span className="shrink-0 tabular-nums">
                      {group.subActions.filter((item) => item.isDone).length} de {group.subActions.length}
                    </span>
                  </button>
                  <Link href={`/workspaces/${journey.workspaceId}?actionId=${journey.actionId}`} aria-label={`Abrir ${group.name} no Workspace`} className="p-1 hover:text-foreground">
                    <ExternalLinkIcon className="size-3" />
                  </Link>
                </div>
                {!isClosed && (
                  <ul className="space-y-0.5">
                    {group.subActions.map((item) => (
                      <ClientPanelItem
                        key={item.id}
                        leadId={leadId}
                        item={item}
                        isOpen={openItemIds.has(item.id)}
                        canEdit={journey.canEditItems}
                        members={journey.members}
                        onToggleOpen={() => setOpenItemIds((current) => toggleId(current, item.id))}
                      />
                    ))}
                  </ul>
                )}
              </div>
            );
          })}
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

      {journey && isCardOpen && (
        <ViewActionModal
          actionId={journey.actionId}
          open
          onOpenChange={(open) => {
            setIsCardOpen(open);
            if (!open) void refreshPanel();
          }}
        />
      )}
    </div>
  );
}
