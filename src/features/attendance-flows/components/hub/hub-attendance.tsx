"use client";

import { parseAsString, useQueryState } from "nuqs";
import { SmartphoneIcon } from "lucide-react";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";
import { formatPhoneWithCountry } from "@/utils/format-phone";
import { GUIDE_ANCHORS } from "@/features/astro-guides/lib/anchors";
import { useQueryTrackings } from "@/features/trackings/hooks/use-trackings";
import { ChatBotIa } from "@/features/tracking-settings/components/chatbot-ia";
import { Interactions } from "@/features/tracking-settings/components/interactions";
import { FlowAttendiment } from "@/features/tracking-settings/components/flow-attendiment";
import { HubEmpty, HubHeader } from "./hub-list";
import { ATTENDANCE_SECTIONS } from "./flowastro-hub-nav";

// Atendimento (spec 0186, RF-4): as mesmas telas das Configurações do funil, escolhendo o número aqui.
// A seção (IA, cliente sem resposta, consultores) vem do menu lateral, pelo ?secao.

const SECTION_DESCRIPTIONS: Record<string, string> = {
  ia: "Como a IA responde quando nenhum fluxo assume a conversa.",
  interacoes: "O que fazer quando o cliente fica sem resposta da equipe.",
  consultores: "Como as conversas são divididas entre os consultores.",
};

export function HubAttendance() {
  const { trackings, isLoading } = useQueryTrackings();
  const [selectedTrackingId, setSelectedTrackingId] = useQueryState("numero", parseAsString);
  const [section] = useQueryState("secao", parseAsString.withDefault("ia"));
  const currentSection = ATTENDANCE_SECTIONS.find((item) => item.value === section) ?? ATTENDANCE_SECTIONS[0];
  const numbers = trackings.filter((tracking) => tracking.whatsappInstance);
  const current = numbers.find((tracking) => tracking.id === selectedTrackingId) ?? numbers[0];

  const header = (
    <HubHeader title={currentSection.label} description={SECTION_DESCRIPTIONS[currentSection.value]} />
  );

  if (isLoading) {
    return (
      <>
        {header}
        <div className="flex justify-center py-16">
          <Spinner />
        </div>
      </>
    );
  }

  if (!current) {
    return (
      <>
        {header}
        <HubEmpty
          icon={SmartphoneIcon}
          title="Nenhum número nos seus funis"
          description="Conecte um WhatsApp em Configurações › Integrações de um funil para configurar o atendimento dele."
        />
      </>
    );
  }

  return (
    <>
      {header}
      <div data-guide={GUIDE_ANCHORS.flowastroAttendanceNumber.id} className="mb-5 flex gap-2 overflow-x-auto pb-1">
        {numbers.map((tracking) => {
          const isSelected = tracking.id === current.id;
          const isConnected = tracking.whatsappInstance?.status === "CONNECTED";
          return (
            <button
              key={tracking.id}
              type="button"
              onClick={() => setSelectedTrackingId(tracking.id)}
              className={cn(
                "min-w-44 shrink-0 rounded-2xl border bg-card px-4 py-2.5 text-left transition-colors",
                isSelected ? "border-foreground" : "hover:bg-muted/40",
              )}
            >
              <span className="block truncate text-sm font-medium">{tracking.name}</span>
              <span className="block truncate text-xs text-muted-foreground">
                {formatPhoneWithCountry(tracking.whatsappInstance?.phoneNumber) || "sem número"}
                {isConnected ? "" : " · desconectado"}
              </span>
            </button>
          );
        })}
      </div>

      {currentSection.value === "ia" && <ChatBotIa key={current.id} trackingId={current.id} />}
      {currentSection.value === "interacoes" && <Interactions key={current.id} trackingId={current.id} />}
      {currentSection.value === "consultores" && <FlowAttendiment key={current.id} trackingId={current.id} />}
    </>
  );
}
