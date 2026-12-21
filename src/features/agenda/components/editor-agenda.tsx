"use client";

import { Suspense } from "react";
import { useQueryState } from "nuqs";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Spinner } from "@/components/ui/spinner";
import { useSuspenseAgenda } from "../hooks/use-agenda";
import { Availability } from "./availability";
import { ClientMessages } from "./client-messages";
import { General } from "./general";
import { HeaderAgenda } from "./header";
import { Notifications } from "./notifications";
import { Workflow } from "./workflow";

// Configuração de uma agenda (spec 0184, opção B): abas no topo, conteúdo na largura toda.

interface EditorAgendaProps {
  agendaId: string;
}

const EDITOR_TABS = [
  { label: "Geral", value: "general" },
  { label: "Horários", value: "availability" },
  { label: "Funil", value: "workflow" },
  { label: "Avisos da equipe", value: "notifications" },
  { label: "Mensagens ao cliente", value: "client-messages" },
] as const;

export function EditorAgenda({ agendaId }: EditorAgendaProps) {
  const { data } = useSuspenseAgenda(agendaId);
  const [tab, setTab] = useQueryState("tab", { defaultValue: "general" });

  const hasOpenDay = data.agenda.availabilities.some(
    (availability) =>
      availability.isActive && availability.timeSlots.length > 0,
  );
  const tabWarnings: Partial<
    Record<(typeof EDITOR_TABS)[number]["value"], string>
  > = hasOpenDay
    ? {}
    : { availability: "Nenhum dia aberto: ninguém consegue marcar." };

  return (
    <Tabs value={tab} onValueChange={setTab} className="h-full w-full gap-0">
      {/* Cabeçalho e abas fixos juntos; z-20 fica acima do z-10 do botão do Switch. */}
      <div className="sticky top-0 z-20 bg-background">
        <HeaderAgenda agendaId={agendaId} />
        <TabsList className="mx-5 h-auto w-[calc(100%-2.5rem)] justify-start overflow-x-auto gap-1 rounded-none border-0 border-b bg-transparent p-0">
          {EDITOR_TABS.map((editorTab) => {
            const warning = tabWarnings[editorTab.value];
            return (
              <TabsTrigger
                key={editorTab.value}
                value={editorTab.value}
                title={warning}
                className="-mb-px h-10 flex-none gap-2 rounded-none border-0 border-b-2 border-transparent bg-transparent px-3 text-sm text-muted-foreground shadow-none data-[state=active]:border-foreground data-[state=active]:bg-transparent data-[state=active]:text-foreground data-[state=active]:shadow-none"
              >
                {editorTab.label}
                {warning && (
                  <span
                    className="size-1.5 rounded-full bg-warning"
                    aria-label={warning}
                  />
                )}
              </TabsTrigger>
            );
          })}
        </TabsList>
      </div>

      <div className="px-5 pb-6 pt-5">
        <TabsContent value="general">
          <General defaultValues={data.agenda} />
        </TabsContent>
        <TabsContent value="availability">
          <Suspense
            fallback={
              <div className="flex h-full items-center justify-center">
                <Spinner />
              </div>
            }
          >
            <Availability
              agendaId={agendaId}
              availabilities={data.agenda.availabilities}
              slotDuration={data.agenda.slotDuration}
            />
          </Suspense>
        </TabsContent>
        <TabsContent value="workflow">
          <Workflow defaultValues={data.agenda} />
        </TabsContent>
        <TabsContent value="notifications">
          <Notifications defaultValues={data.agenda} />
        </TabsContent>
        <TabsContent value="client-messages">
          <ClientMessages agendaId={agendaId} />
        </TabsContent>
      </div>
    </Tabs>
  );
}
