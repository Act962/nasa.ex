"use client";

import { AlertTriangleIcon, PhoneCallIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import type { AiCapabilities } from "@/features/tracking-chat-ai/lib/capabilities";
import { isHumanCallsEnabled } from "@/features/tracking-chat/lib/human-call/human-call-events";
import { useCallingStatus, useEnableCalling } from "@/features/tracking-chat/hooks/use-human-call";

// Quem atende a ligação do WhatsApp oficial, tempo do toque e gravação (spec 0202, RF-1, RF-2, RF-13, RF-16, RF-19).

const ANSWERED_BY_OPTIONS: Array<{ value: AiCapabilities["voiceCallAnsweredBy"]; label: string }> = [
  { value: "astro", label: "Astro" },
  { value: "team", label: "Equipe" },
  { value: "team_then_astro", label: "Equipe, e o Astro se ninguém atender" },
];

const RING_SECONDS_OPTIONS = [15, 25, 35, 45];

const BLOCKED_LABEL: Record<string, string> = {
  token_expired: "A conexão do número com a Meta expirou. Reconecte o número.",
  app_permission: "A Órbita ainda não tem a permissão da Meta para configurar ligações. Quem resolve: a equipe da Órbita.",
  messaging_limit: "A Meta só libera ligações a partir do limite de 2.000 conversas.",
  calling_disabled: "As ligações estão desligadas neste número.",
  number_restricted: "A Meta restringiu este número. Veja o status no Gerenciador do WhatsApp.",
  rate_limited: "A Meta pediu para esperar um pouco antes de tentar de novo.",
  sdp_rejected: "O áudio de uma ligação não conectou. Confira microfone, internet e firewall.",
};

export function CallAnsweringSettings({
  trackingId,
  capabilities,
  onChange,
}: {
  trackingId: string;
  capabilities: AiCapabilities;
  onChange: (capabilities: AiCapabilities) => void;
}) {
  const statusQuery = useCallingStatus(trackingId, isHumanCallsEnabled());
  const enableCalling = useEnableCalling();
  if (!isHumanCallsEnabled()) return null;
  const status = statusQuery.data;
  if (status && !status.isOfficial) return null;

  if (status?.isOfficial && status.isCoexistence) {
    return (
      <div className="flex items-start gap-3 rounded-lg border p-4">
        <PhoneCallIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
        <div className="min-w-0 space-y-1">
          <p className="text-sm font-medium">Ligações do WhatsApp</p>
          <p className="text-xs text-muted-foreground">
            Este número também está no aplicativo WhatsApp Business do celular (Coexistência). Nesse caso a Meta não entrega as ligações ao Órbita: elas tocam só
            no celular. Para atender por aqui, use um número só da API oficial.
          </p>
        </div>
      </div>
    );
  }

  const isCallingOn = status?.isOfficial && status.callingStatus === "ENABLED";
  const blockedText = status?.isOfficial && status.callingBlockedCode ? BLOCKED_LABEL[status.callingBlockedCode] ?? "A Meta recusou a última ação de ligação." : null;

  return (
    <div className="space-y-4 rounded-lg border p-4">
      <div className="flex items-start gap-3">
        <PhoneCallIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
        <div className="min-w-0 flex-1 space-y-1">
          <p className="text-sm font-medium">Ligações do WhatsApp</p>
          <p className="text-xs text-muted-foreground">
            {isCallingOn ? "As ligações estão ativas neste número." : "Ative as ligações para o cliente poder ligar para este número."}
          </p>
        </div>
        {!isCallingOn && (
          <Button
            size="sm"
            variant="outline"
            disabled={enableCalling.isPending}
            onClick={() =>
              enableCalling.mutate(
                { trackingId },
                {
                  onSuccess: () => toast.success("Ligações ativadas neste número."),
                  onError: (enableError) => toast.warning(enableError.message, { duration: 12000 }),
                },
              )
            }
          >
            {enableCalling.isPending ? "Ativando…" : "Ativar ligações neste número"}
          </Button>
        )}
      </div>

      {blockedText && (
        <p className="flex items-start gap-2 rounded-md bg-warning/10 p-2 text-xs text-warning">
          <AlertTriangleIcon className="mt-0.5 size-3.5 shrink-0" /> {blockedText}
        </p>
      )}

      <div className="space-y-2">
        <p className="text-xs text-muted-foreground">Quem atende a ligação</p>
        <div className="flex flex-wrap gap-2">
          {ANSWERED_BY_OPTIONS.map((option) => (
            <Button
              key={option.value}
              type="button"
              size="sm"
              variant={capabilities.voiceCallAnsweredBy === option.value ? "default" : "outline"}
              className="rounded-full"
              onClick={() => onChange({ ...capabilities, voiceCallAnsweredBy: option.value })}
            >
              {option.label}
            </Button>
          ))}
        </div>
        {capabilities.voiceCallAnsweredBy !== "astro" && (
          <>
            <p className="pt-1 text-xs text-muted-foreground">
              Toca para todos os participantes do funil com o Órbita aberto, no computador ou no celular, por:
            </p>
            <div className="flex flex-wrap gap-2">
              {RING_SECONDS_OPTIONS.map((seconds) => (
                <Button
                  key={seconds}
                  type="button"
                  size="sm"
                  variant={capabilities.voiceCallRingSeconds === seconds ? "default" : "outline"}
                  className="rounded-full"
                  onClick={() => onChange({ ...capabilities, voiceCallRingSeconds: seconds })}
                >
                  {seconds} s
                </Button>
              ))}
            </div>
          </>
        )}
      </div>

      <div className="space-y-2">
        <label className="flex items-center justify-between gap-3">
          <span>
            <span className="block text-sm">Gravar as ligações</span>
            <span className="block text-xs text-muted-foreground">
              A Meta avisa os dois lados antes de gravar. O áudio fica na conversa do lead e em N-Box › Ligações gravadas.
            </span>
          </span>
          <Switch checked={capabilities.voiceCallRecord} onCheckedChange={(voiceCallRecord) => onChange({ ...capabilities, voiceCallRecord })} />
        </label>
        {capabilities.voiceCallRecord && (
          <Textarea
            maxLength={250}
            rows={2}
            placeholder="Motivo da gravação, falado no aviso (ex.: Qualidade do atendimento e registro do que foi combinado)"
            value={capabilities.voiceCallRecordPurpose}
            onChange={(event) => onChange({ ...capabilities, voiceCallRecordPurpose: event.target.value })}
          />
        )}
      </div>
    </div>
  );
}
