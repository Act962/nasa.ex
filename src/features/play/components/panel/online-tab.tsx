"use client";

import { useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { toast } from "sonner";
import { CopyIcon, DownloadIcon, ShieldAlertIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { OfficialTemplatePicker } from "@/features/tracking-chat/components/official-template-picker";
import { isOnlineModeOpen, type PlayOnlineSettings } from "../../lib/play-settings";

// Aba "Online" (spec 0207, RF-1): link aberto, QR, limites e confirmação pelo WhatsApp.

const cardClass = "space-y-3 rounded-2xl border bg-card p-4 shadow-sm";
const CODE_VARIABLES = [{ token: "{{codigo}}", label: "Código de 6 dígitos" }] as const;
const CODE_ORDER = ["{{codigo}}"] as const;
const CODE_CATEGORIES = ["AUTHENTICATION"] as const;

function toLocalInput(iso: string | null): string {
  if (!iso) return "";
  const date = new Date(iso);
  const offsetMs = date.getTimezoneOffset() * 60_000;
  return new Date(date.getTime() - offsetMs).toISOString().slice(0, 16);
}

export function OnlineTab({
  gameId,
  online,
  leadTrackingId,
  hasOfficialNumber,
  hasRegistration,
  isSaving,
  onSave,
}: {
  gameId: string;
  online: PlayOnlineSettings;
  leadTrackingId: string | null;
  hasOfficialNumber: boolean;
  hasRegistration: boolean;
  isSaving: boolean;
  onSave: (online: PlayOnlineSettings) => void;
}) {
  const [draft, setDraft] = useState(online);
  const isDirty = JSON.stringify(draft) !== JSON.stringify(online);
  const update = (patch: Partial<PlayOnlineSettings>) => setDraft((current) => ({ ...current, ...patch }));
  const link = typeof window === "undefined" ? `/jogo/${gameId}` : `${window.location.origin}/jogo/${gameId}`;
  const isOpenNow = isOnlineModeOpen(online);
  const isCodeMissingTemplate = draft.requirePhoneCode && (!draft.codeTemplateName || !draft.codeTemplateLanguage);

  const copyLink = async () => {
    await navigator.clipboard.writeText(link);
    toast.success("Link copiado");
  };

  const downloadQr = () => {
    const svg = document.getElementById(`online-qr-${gameId}`);
    if (!svg) return;
    const blob = new Blob([new XMLSerializer().serializeToString(svg)], { type: "image/svg+xml" });
    const anchor = document.createElement("a");
    anchor.href = URL.createObjectURL(blob);
    anchor.download = "qr-jogo-online.svg";
    anchor.click();
    URL.revokeObjectURL(anchor.href);
  };

  return (
    <div className="grid max-w-5xl gap-6 lg:grid-cols-2">
      <div className="space-y-4">
        <div className={cardClass}>
          <label className="flex items-center gap-3">
            <Switch checked={draft.isEnabled} onCheckedChange={(isEnabled) => update({ isEnabled })} disabled={!hasRegistration} />
            <span className="text-base font-semibold">Jogo aberto por link</span>
          </label>
          <p className="text-xs text-muted-foreground">O público joga no próprio celular, sem baixar nada. Cada pessoa faz o cadastro antes de jogar.</p>
          {!hasRegistration ? <p className="text-xs text-warning">Escolha o cadastro (rápido ou formulário) em &quot;Cadastro e regras&quot;: sem cadastro não há como limitar as jogadas.</p> : null}
          <div className="space-y-1">
            <Label>Termina em (opcional)</Label>
            <Input
              type="datetime-local"
              value={toLocalInput(draft.endsAt)}
              onChange={(event) => update({ endsAt: event.target.value ? new Date(event.target.value).toISOString() : null })}
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label>Prêmios por dia (opcional)</Label>
              <Input
                type="number"
                min={1}
                placeholder="Sem limite"
                value={draft.dailyPrizeLimit ?? ""}
                onChange={(event) => update({ dailyPrizeLimit: event.target.value ? Math.max(1, Number(event.target.value)) : null })}
              />
            </div>
            <div className="space-y-1">
              <Label>Cadastros por conexão, por hora</Label>
              <Input type="number" min={1} value={draft.ipHourlyLimit} onChange={(event) => update({ ipHourlyLimit: Math.max(1, Number(event.target.value) || 1) })} />
            </div>
          </div>
          <p className="text-xs text-muted-foreground">
            Jogadas por telefone seguem a regra de &quot;Cadastro e regras&quot; (1 por jogo ou 1 por dia). Batido o limite de prêmios do dia, só sai &quot;Não foi dessa vez&quot; até o dia seguinte.
            Cada cadastro é uma jogada inteira: mexer no jogo e voltar para continuar não contam. Muita gente no mesmo Wi-Fi conta como uma conexão: aumente o número em loja ou evento.
          </p>
        </div>

        <div className={cardClass}>
          <label className="flex items-center gap-3">
            <Switch checked={draft.requirePhoneCode} onCheckedChange={(requirePhoneCode) => update({ requirePhoneCode })} />
            <span className="text-base font-semibold">Confirmar o telefone pelo WhatsApp</span>
          </label>
          <p className="text-xs text-muted-foreground">
            Antes de jogar, a pessoa recebe um código de 6 dígitos no WhatsApp. Sai pelo número oficial do funil, com modelo de <strong>Autenticação</strong> aprovado pela Meta. A Meta cobra por
            mensagem enviada.
          </p>
          {draft.requirePhoneCode ? (
            !leadTrackingId ? (
              <p className="text-xs text-warning">Escolha o funil do lead em &quot;Cadastro e regras&quot;: o código sai pelo número desse funil.</p>
            ) : !hasOfficialNumber ? (
              <p className="text-xs text-warning">O funil escolhido não tem número da API oficial. Número conectado por QR não envia código (risco de bloqueio).</p>
            ) : (
              <OfficialTemplatePicker
                senderTrackingId={leadTrackingId}
                value={draft.codeTemplateName && draft.codeTemplateLanguage ? { name: draft.codeTemplateName, language: draft.codeTemplateLanguage, params: ["{{codigo}}"], hasImageHeader: false } : null}
                onChange={(selection) => update({ codeTemplateName: selection?.name ?? null, codeTemplateLanguage: selection?.language ?? null })}
                variables={CODE_VARIABLES}
                suggestedOrder={CODE_ORDER}
                categories={CODE_CATEGORIES}
                title="Modelo de autenticação"
                sends="code_button"
                description="O código entra no texto e no botão de copiar do modelo."
                noneLabel="Sem modelo"
                emptyText="Nenhum modelo de Autenticação aprovado neste número. Crie um em Campanhas."
              />
            )
          ) : (
            <p className="flex items-start gap-2 rounded-xl bg-warning/10 p-3 text-xs text-warning">
              <ShieldAlertIcon className="mt-0.5 size-4 shrink-0" />
              Sem confirmação, qualquer pessoa pode inventar telefones e jogar várias vezes. Use o limite de prêmios por dia.
            </p>
          )}
        </div>

        <Button onClick={() => onSave(draft)} disabled={!isDirty || isSaving || isCodeMissingTemplate}>
          {isCodeMissingTemplate ? "Escolha o modelo para salvar" : "Salvar"}
        </Button>
      </div>

      <div className={cardClass}>
        <p className="text-base font-semibold">Link para divulgar</p>
        <p className="text-xs text-muted-foreground">{isOpenNow ? "O jogo está aberto: quem tiver o link pode jogar." : "Desligado ou encerrado: o link mostra \"Este jogo não está disponível\"."}</p>
        <div className="flex gap-2">
          <Input readOnly value={link} className="font-mono text-xs" />
          <Button variant="outline" size="icon" onClick={() => void copyLink()} aria-label="Copiar link">
            <CopyIcon className="size-4" />
          </Button>
        </div>
        <div className="flex flex-col items-center gap-3 rounded-xl bg-white p-4">
          <QRCodeSVG id={`online-qr-${gameId}`} value={link} size={220} />
        </div>
        <Button variant="outline" onClick={downloadQr} className="gap-2">
          <DownloadIcon className="size-4" /> Baixar QR
        </Button>
        <p className="text-xs text-muted-foreground">Quer o mesmo jogo no evento e online com estoques separados? Use &quot;Duplicar&quot; no topo e ligue o link só na cópia.</p>
      </div>
    </div>
  );
}
