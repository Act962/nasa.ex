"use client";

import { PHOTO_TRANSITION_OPTIONS } from "../../lib/photo-transitions";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { OfficialTemplatePicker } from "@/features/tracking-chat/components/official-template-picker";
import { PLAY_PHOTO_COUNTDOWNS, PLAY_PHOTO_MAX_FRAMES, PLAY_PHOTO_VARIABLES, type PlayPhotoSettings } from "../../lib/play-settings";
import { PhotoFramesField } from "./photo-frames-field";
import { MediaField } from "./media-field";

// Aba "Foto" do Foto Totem (spec 0206, RF-2): moldura, câmera, Instagram (fila do Planner) e WhatsApp.

const cardClass = "space-y-3 rounded-2xl border bg-card p-4 shadow-sm";
const SUGGESTED_ORDER = ["{{nome}}", "{{foto}}", "{{jogo}}", "{{empresa}}"] as const;
const TEMPLATE_CATEGORIES = ["UTILITY", "MARKETING"] as const;

export function PhotoTab({
  photo,
  leadTrackingId,
  registrationMode,
  hasOfficialNumber,
  isSaving,
  onSave,
}: {
  photo: PlayPhotoSettings;
  leadTrackingId: string | null;
  registrationMode: "NONE" | "QUICK" | "FORM";
  hasOfficialNumber: boolean;
  isSaving: boolean;
  onSave: (photo: PlayPhotoSettings) => void;
}) {
  const isVisitorPhoneBlocked = registrationMode !== "NONE" && !leadTrackingId;
  // Jogo antigo com uma moldura só: aparece como a primeira da lista (spec 0213, RF-3).
  const [draft, setDraft] = useState<PlayPhotoSettings>(() =>
    photo.frames.length === 0 && photo.frameUrl ? { ...photo, frames: [{ id: "legacy", name: "Moldura", url: photo.frameUrl, orientation: photo.frameOrientation }] } : photo,
  );
  const isDirty = JSON.stringify(draft) !== JSON.stringify(photo);
  const update = (patch: Partial<PlayPhotoSettings>) => setDraft((current) => ({ ...current, ...patch }));

  return (
    <div className="grid max-w-5xl gap-6 lg:grid-cols-2">
      <div className="space-y-4">
        <div className={cardClass}>
          <p className="text-base font-semibold">Molduras</p>
          <p className="text-xs text-muted-foreground">Até {PLAY_PHOTO_MAX_FRAMES}, PNG com o meio transparente (em pé 1080×1920, deitada 1920×1080). Com mais de uma, o visitante escolhe no totem. O logo do Visual entra por cima.</p>
          <PhotoFramesField frames={draft.frames} orientation={draft.frameOrientation} onChange={(frames) => update({ frames, frameUrl: frames[0]?.url || null })} />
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
          <div className="space-y-1">
            <Label>Quem tira a foto</Label>
            <Select value={draft.cameraSource} onValueChange={(value) => update({ cameraSource: value as PlayPhotoSettings["cameraSource"] })}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="DEVICE">Câmera do aparelho (embutida ou webcam)</SelectItem>
                <SelectItem value="VISITOR_PHONE" disabled={isVisitorPhoneBlocked}>
                  Celular do visitante (QR no totem)
                </SelectItem>
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">
              {draft.cameraSource === "DEVICE"
                ? "A webcam do totem é escolhida nos ajustes do próprio totem (engrenagem com senha)."
                : "O totem mostra um QR que muda a cada 2 minutos. O visitante tira a foto no próprio celular e ela aparece no telão."}
            </p>
            {isVisitorPhoneBlocked ? <p className="text-xs text-muted-foreground">Para usar o celular do visitante com cadastro, escolha o funil na aba Cadastro e regras (ou use &quot;Sem cadastro&quot;).</p> : null}
            {draft.cameraSource === "VISITOR_PHONE" && registrationMode === "NONE" ? (
              <p className="rounded-md bg-muted px-3 py-2 text-xs text-muted-foreground">Sem cadastro: qualquer pessoa com o QR tira a foto. Não cria lead, não manda WhatsApp nem vai para o Instagram, e não há limite por pessoa.</p>
            ) : null}
          </div>
          {draft.cameraSource === "VISITOR_PHONE" ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label>Foto pronta aparece em</Label>
                <Select value={draft.showResultOn} onValueChange={(value) => update({ showResultOn: value as PlayPhotoSettings["showResultOn"] })}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="BOTH">Celular e telão</SelectItem>
                    <SelectItem value="PHONE">Só no celular</SelectItem>
                    <SelectItem value="SCREEN">Só no telão</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>Baixar a foto</Label>
                <Select value={draft.downloadOn} onValueChange={(value) => update({ downloadOn: value as PlayPhotoSettings["downloadOn"] })}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="PHONE">Botão no celular</SelectItem>
                    <SelectItem value="SCREEN">QR no telão</SelectItem>
                    <SelectItem value="BOTH">Os dois</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>Segundos da foto no telão</Label>
                <Input type="number" min={5} max={60} value={draft.screenSeconds} onChange={(event) => update({ screenSeconds: Math.min(60, Math.max(5, Number(event.target.value) || 15)) })} />
              </div>
              <p className="self-end text-xs text-muted-foreground">A moldura sai sempre na foto. Enquanto a pessoa enquadra, ela aparece no celular.</p>
            </div>
          ) : null}
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label>{draft.cameraSource === "DEVICE" ? "Qual câmera" : "Câmera do celular"}</Label>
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
              <Label>Contagem antes da foto</Label>
              <Select value={String(draft.countdownSeconds)} onValueChange={(value) => update({ countdownSeconds: Number(value) as PlayPhotoSettings["countdownSeconds"] })}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {PLAY_PHOTO_COUNTDOWNS.map((seconds) => (
                    <SelectItem key={seconds} value={String(seconds)}>
                      {seconds} segundos
                    </SelectItem>
                  ))}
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

        <div className={cardClass}>
          <label className="flex items-center gap-3">
            <Switch checked={draft.allowEdit} onCheckedChange={(allowEdit) => update({ allowEdit })} />
            <span className="text-base font-semibold">Deixar enfeitar a foto</span>
          </label>
          <p className="text-xs text-muted-foreground">Antes de salvar, o visitante põe emojis, desenha com o dedo e escreve. A moldura fica sempre por cima.</p>
          {draft.allowEdit ? (
            <div className="space-y-1">
              <Label>Tempo máximo para enfeitar (segundos)</Label>
              <Input type="number" min={30} max={300} value={draft.editSeconds} onChange={(event) => update({ editSeconds: Math.min(300, Math.max(30, Number(event.target.value) || 90)) })} />
            </div>
          ) : null}
        </div>

        <div className={cardClass}>
          <label className="flex items-center gap-3">
            <Switch checked={draft.slideshow.isEnabled} onCheckedChange={(isEnabled) => update({ slideshow: { ...draft.slideshow, isEnabled } })} />
            <span className="text-base font-semibold">Slide das fotos com o totem parado</span>
          </label>
          <p className="text-xs text-muted-foreground">Quando ninguém está usando, o totem mostra as fotos de quem aceitou aparecer na tela. Nunca mostra nome nem telefone.</p>
          {draft.slideshow.isEnabled || draft.cameraSource === "VISITOR_PHONE" ? (
            <div className="space-y-1 sm:max-w-xs">
              <Label>Animação de troca das fotos</Label>
              <Select value={draft.transition} onValueChange={(value) => update({ transition: value as PlayPhotoSettings["transition"] })}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {PHOTO_TRANSITION_OPTIONS.map((option) => (
                    <SelectItem key={option.id} value={option.id}>
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          ) : null}
          {draft.slideshow.isEnabled ? (
            <>
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="space-y-1">
                  <Label>Segundos por foto</Label>
                  <Input type="number" min={3} max={15} value={draft.slideshow.seconds} onChange={(event) => update({ slideshow: { ...draft.slideshow, seconds: Math.min(15, Math.max(3, Number(event.target.value) || 5)) } })} />
                </div>
                <div className="space-y-1">
                  <Label>Fotos de até</Label>
                  <Select value={String(draft.slideshow.periodHours)} onValueChange={(value) => update({ slideshow: { ...draft.slideshow, periodHours: Number(value) as 6 | 24 | 72 } })}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="6">6 horas atrás</SelectItem>
                      <SelectItem value="24">24 horas atrás</SelectItem>
                      <SelectItem value="72">3 dias atrás</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label>Moderação</Label>
                  <Select value={draft.slideshow.moderation} onValueChange={(value) => update({ slideshow: { ...draft.slideshow, moderation: value as "DIRECT" | "APPROVE" } })}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="DIRECT">Entra direto</SelectItem>
                      <SelectItem value="APPROVE">Aprovar antes</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <p className="text-xs text-muted-foreground">
                {draft.slideshow.moderation === "DIRECT" ? "A foto entra no slide assim que é salva. Para tirar uma, use a aba Jogadas ou a engrenagem do totem." : "A foto só entra no slide depois que alguém aprova, na aba Jogadas ou na engrenagem do totem."}
              </p>
              <div className="space-y-1">
                <Label>Texto do aceite do slide</Label>
                <Input value={draft.screenConsentText} maxLength={200} onChange={(event) => update({ screenConsentText: event.target.value })} />
                <p className="text-xs text-muted-foreground">Aceite separado do Instagram, desmarcado por padrão. Só entra no slide quem marcar.</p>
              </div>
            </>
          ) : null}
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
