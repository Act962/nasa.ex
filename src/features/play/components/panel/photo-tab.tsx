"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { OfficialTemplatePicker } from "@/features/tracking-chat/components/official-template-picker";
import { PLAY_PHOTO_VARIABLES, type PlayPhotoSettings } from "../../lib/play-settings";
import { MediaField } from "./media-field";

// Aba "Foto" do Foto Totem (spec 0206, RF-2): moldura, câmera, Instagram (fila do Planner) e WhatsApp.

const cardClass = "space-y-3 rounded-2xl border bg-card p-4 shadow-sm";
const SUGGESTED_ORDER = ["{{nome}}", "{{foto}}", "{{jogo}}", "{{empresa}}"] as const;
const TEMPLATE_CATEGORIES = ["UTILITY", "MARKETING"] as const;

export function PhotoTab({
  photo,
  leadTrackingId,
  hasOfficialNumber,
  isSaving,
  onSave,
}: {
  photo: PlayPhotoSettings;
  leadTrackingId: string | null;
  hasOfficialNumber: boolean;
  isSaving: boolean;
  onSave: (photo: PlayPhotoSettings) => void;
}) {
  const [draft, setDraft] = useState(photo);
  const isDirty = JSON.stringify(draft) !== JSON.stringify(photo);
  const update = (patch: Partial<PlayPhotoSettings>) => setDraft((current) => ({ ...current, ...patch }));

  return (
    <div className="grid max-w-5xl gap-6 lg:grid-cols-2">
      <div className="space-y-4">
        <div className={cardClass}>
          <p className="text-base font-semibold">Moldura</p>
          <p className="text-xs text-muted-foreground">PNG com o meio transparente, no mesmo formato da foto (vertical 1080×1920 ou horizontal 1920×1080). O logo do Visual entra por cima.</p>
          <MediaField label="Moldura (PNG)" value={draft.frameUrl} onChange={(frameUrl) => update({ frameUrl })} />
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label>Formato da foto</Label>
              <Select value={draft.frameOrientation} onValueChange={(value) => update({ frameOrientation: value as PlayPhotoSettings["frameOrientation"] })}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="portrait">Vertical (stories 9:16)</SelectItem>
                  <SelectItem value="landscape">Horizontal (16:9)</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>Logo na foto</Label>
              <Select value={draft.logoPosition} onValueChange={(value) => update({ logoPosition: value as PlayPhotoSettings["logoPosition"] })}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="bottom">Embaixo</SelectItem>
                  <SelectItem value="top">Em cima</SelectItem>
                  <SelectItem value="none">Sem logo</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
        </div>

        <div className={cardClass}>
          <p className="text-base font-semibold">Câmera</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label>Qual câmera</Label>
              <Select value={draft.facingMode} onValueChange={(value) => update({ facingMode: value as PlayPhotoSettings["facingMode"] })}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="user">Frontal (selfie)</SelectItem>
                  <SelectItem value="environment">Traseira</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>Tentativas por pessoa</Label>
              <Input type="number" min={1} max={5} value={draft.maxAttempts} onChange={(event) => update({ maxAttempts: Math.min(5, Math.max(1, Number(event.target.value) || 1)) })} />
            </div>
          </div>
          <label className="flex items-center gap-3">
            <Switch checked={draft.isMirrored} onCheckedChange={(isMirrored) => update({ isMirrored })} />
            <span className="text-sm">Espelhar (como um espelho, mais natural na selfie)</span>
          </label>
          <div className="space-y-1">
            <Label>Texto do aceite de uso de imagem</Label>
            <Input value={draft.imageConsentText} maxLength={200} onChange={(event) => update({ imageConsentText: event.target.value })} />
            <p className="text-xs text-muted-foreground">Aparece no cadastro rápido. Sem esse aceite a foto não vai para o Instagram.</p>
          </div>
        </div>
      </div>

      <div className="space-y-4">
        <div className={cardClass}>
          <label className="flex items-center gap-3">
            <Switch checked={draft.instagram.isEnabled} onCheckedChange={(isEnabled) => update({ instagram: { ...draft.instagram, isEnabled } })} />
            <span className="text-base font-semibold">Mandar para o Instagram da empresa</span>
          </label>
          <p className="text-xs text-muted-foreground">
            A foto vira post no Planner e entra na fila de aprovação. Ninguém publica sem alguém da equipe aprovar. Só fotos com o aceite de imagem.
          </p>
          {draft.instagram.isEnabled ? (
            <>
              <div className="space-y-1">
                <Label>Formato</Label>
                <Select value={draft.instagram.format} onValueChange={(value) => update({ instagram: { ...draft.instagram, format: value as PlayPhotoSettings["instagram"]["format"] } })}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="STATIC">Post no feed</SelectItem>
                    <SelectItem value="STORY">Story</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>Legenda</Label>
                <Textarea rows={3} maxLength={2000} value={draft.instagram.caption} onChange={(event) => update({ instagram: { ...draft.instagram, caption: event.target.value } })} />
                <p className="text-xs text-muted-foreground">Variáveis: {"{{nome}}"}, {"{{jogo}}"}, {"{{empresa}}"}.</p>
              </div>
            </>
          ) : null}
        </div>

        <div className={cardClass}>
          <label className="flex items-center gap-3">
            <Switch checked={draft.whatsapp.isEnabled} onCheckedChange={(isEnabled) => update({ whatsapp: { ...draft.whatsapp, isEnabled } })} />
            <span className="text-base font-semibold">Mandar a foto pelo WhatsApp</span>
          </label>
          <p className="text-xs text-muted-foreground">
            Só para quem marcou o aceite de contato no cadastro rápido. Modelo com imagem no cabeçalho manda a foto; sem imagem, use {"{{foto}}"} no texto para mandar o link.
          </p>
          {draft.whatsapp.isEnabled ? (
            !leadTrackingId ? (
              <p className="text-xs text-warning">Escolha o funil do lead em &quot;Cadastro e regras&quot;: a foto sai pelo número desse funil.</p>
            ) : !hasOfficialNumber ? (
              <p className="text-xs text-warning">O funil escolhido não tem número da API oficial conectado. Sem ele a foto não sai.</p>
            ) : (
              <OfficialTemplatePicker
                senderTrackingId={leadTrackingId}
                value={
                  draft.whatsapp.templateName && draft.whatsapp.templateLanguage
                    ? { name: draft.whatsapp.templateName, language: draft.whatsapp.templateLanguage, params: draft.whatsapp.templateParams, hasImageHeader: draft.whatsapp.hasImageHeader }
                    : null
                }
                onChange={(selection) =>
                  update({
                    whatsapp: {
                      ...draft.whatsapp,
                      templateName: selection?.name ?? null,
                      templateLanguage: selection?.language ?? null,
                      templateParams: selection?.params ?? [],
                      hasImageHeader: selection?.hasImageHeader ?? false,
                    },
                  })
                }
                variables={PLAY_PHOTO_VARIABLES}
                suggestedOrder={SUGGESTED_ORDER}
                categories={TEMPLATE_CATEGORIES}
                title="Modelo aprovado da Meta"
                sends="image_header"
                description="A pessoa nunca escreveu para o número, então a Meta só aceita modelo aprovado."
                noneLabel="Sem modelo (a foto não sai pelo WhatsApp)"
                emptyText="Nenhum modelo aprovado neste número. Crie um em Campanhas, de preferência com imagem no cabeçalho."
              />
            )
          ) : null}
        </div>

        <div className="flex justify-end">
          <Button onClick={() => onSave(draft)} disabled={!isDirty || isSaving}>
            Salvar foto
          </Button>
        </div>
      </div>
    </div>
  );
}
