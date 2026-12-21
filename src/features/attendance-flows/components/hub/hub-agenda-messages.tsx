"use client";

import Link from "next/link";
import { CalendarCheck2Icon, LockIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { useAgendaMessageSettings } from "../../hooks/use-attendance-hub";
import { HubEmpty, HubHeader, HubPill, HubRow, HubSection } from "./hub-list";

// Lembretes › Mensagens da agenda (spec 0187, RF-6): o que cada agenda manda ao cliente. A edição fica na agenda.

const KIND_LABELS: Record<string, string> = {
  BOOKED: "Agendou",
  CONFIRMATION: "Confirmação",
  REMINDER: "Lembrete",
  RESCHEDULED: "Remarcou",
  CANCELLED: "Cancelou",
};
const KIND_ORDER = Object.keys(KIND_LABELS);

export function HubAgendaMessages() {
  const { data, isLoading } = useAgendaMessageSettings();
  const header = (
    <HubHeader
      title="Mensagens da agenda"
      description="Agendou, confirmação, lembrete, remarcou e cancelou: o que cada agenda manda sozinha para o cliente."
    />
  );

  if (isLoading || !data) {
    return (
      <>
        {header}
        <div className="flex justify-center py-16">
          <Spinner />
        </div>
      </>
    );
  }

  if (!data.canSeeAgendas) {
    return (
      <>
        {header}
        <HubEmpty icon={LockIcon} title="Sem acesso à Agenda" description="Peça a um administrador a permissão de ver a Agenda para acompanhar estas mensagens." />
      </>
    );
  }

  if (data.agendas.length === 0) {
    return (
      <>
        {header}
        <HubEmpty
          icon={CalendarCheck2Icon}
          title="Nenhuma agenda criada"
          description="Crie uma agenda para mandar confirmação e lembrete do horário aos seus clientes."
          action={
            <Button asChild size="sm" className="mt-2 rounded-full">
              <Link href="/agendas">Abrir Agenda</Link>
            </Button>
          }
        />
      </>
    );
  }

  return (
    <>
      {header}
      <HubSection title="Agendas" count={data.agendas.length}>
        {data.agendas.map((agenda) => {
          const enabledLabels = KIND_ORDER.filter((kind) => agenda.enabledKinds.includes(kind as never)).map((kind) => KIND_LABELS[kind]);
          return (
            <HubRow
              key={agenda.id}
              icon={CalendarCheck2Icon}
              tone={enabledLabels.length > 0 ? "info" : "muted"}
              title={agenda.name}
              detail={enabledLabels.length > 0 ? enabledLabels.join(" · ") : "Nenhuma mensagem ligada"}
              trailing={
                <>
                  <HubPill tone={enabledLabels.length > 0 ? "success" : "muted"}>
                    {enabledLabels.length > 0 ? `${enabledLabels.length} ligada${enabledLabels.length > 1 ? "s" : ""}` : "Desligadas"}
                  </HubPill>
                  <Button asChild size="sm" variant="outline" className="h-8 rounded-full">
                    <Link href={`/agendas/${agenda.id}?tab=client-messages`}>Configurar</Link>
                  </Button>
                </>
              }
            />
          );
        })}
      </HubSection>
    </>
  );
}
