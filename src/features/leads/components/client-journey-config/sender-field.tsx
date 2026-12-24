"use client";

import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { ClientJourneyTracking } from "../../hooks/use-client-journey-config";

// Tracking cujo número manda as mensagens da jornada (spec 0193, RF-22).

const AUTOMATIC_VALUE = "__automatic__";

function describeNumber(tracking: ClientJourneyTracking): string {
  if (!tracking.hasNumber) return "sem número conectado";
  return tracking.phoneNumber ? `+${tracking.phoneNumber.replace(/\D/g, "")}` : "número conectado";
}

export function SenderField({
  trackings,
  value,
  onChange,
  isDisabled = false,
}: {
  trackings: ClientJourneyTracking[];
  value: string | null;
  onChange: (trackingId: string | null) => void;
  isDisabled?: boolean;
}) {
  const sender = trackings.find((tracking) => tracking.id === value) ?? null;
  return (
    <div className="space-y-3">
      <div className="space-y-1.5">
        <Label className="text-[13px] font-normal text-muted-foreground">Tracking com o número de WhatsApp</Label>
        <Select value={value ?? AUTOMATIC_VALUE} disabled={isDisabled} onValueChange={(next) => onChange(next === AUTOMATIC_VALUE ? null : next)}>
          <SelectTrigger className="w-full [&>span]:truncate" aria-label="Tracking com o número de WhatsApp">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={AUTOMATIC_VALUE}>Automático: o número da conversa do cliente</SelectItem>
            {trackings.map((tracking) => (
              <SelectItem key={tracking.id} value={tracking.id} disabled={!tracking.hasNumber}>
                {tracking.name} · {describeNumber(tracking)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      {sender ? (
        <>
          <p className="max-w-prose text-sm text-muted-foreground">
            Todas as mensagens desta jornada saem por este número.{" "}
            {sender.isOfficial ? "Na escolha do modelo, só aparecem os aprovados nele." : "Ele não é da API oficial: sai sempre o texto, sem modelo da Meta."}
          </p>
          <p className="max-w-prose text-sm text-warning">
            Quem conversa por outro número vai receber de um contato novo, e passa a existir também em {sender.name}.
            {sender.isOfficial && " Com a janela de 24h fechada, sai o modelo da Meta, não o texto."}
          </p>
        </>
      ) : (
        <p className="max-w-prose text-sm text-muted-foreground">
          Cada cliente recebe no contato em que já conversa com você. Quem nunca conversou recebe pelo número do tracking em que está.
        </p>
      )}
    </div>
  );
}
