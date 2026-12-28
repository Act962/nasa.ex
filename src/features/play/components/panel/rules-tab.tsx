"use client";

import { useState } from "react";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  PLAY_LIMITS,
  PLAY_LIMIT_LABEL,
  PLAY_REGISTRATION_MODES,
  PLAY_REGISTRATION_MODE_LABEL,
  type PlayGameSettings,
  type PlayLimitValue,
  type PlayRegistrationModeValue,
} from "../../lib/play-settings";
import { NoticesSection } from "./notices-section";

// Cadastro e regras (spec 0204, RF-3, RF-12, RF-15 a RF-19).

const NO_FORM = "none";
const FIRST_STATUS = "first";

type Registration = PlayGameSettings["registration"];
type Notices = PlayGameSettings["notices"];

export type RulesChanges = {
  formId?: string | null;
  registrationMode?: PlayRegistrationModeValue;
  leadTrackingId?: string | null;
  leadStatusId?: string | null;
  extraSettings?: { registration?: Registration; notices?: Notices };
  playLimit?: PlayLimitValue;
  idleSeconds?: number;
  isActive?: boolean;
};

type TrackingOption = { id: string; name: string; statuses: { id: string; name: string }[]; hasOfficialNumber: boolean };

type Props = {
  registrationMode: PlayRegistrationModeValue;
  formId: string | null;
  forms: { id: string; name: string; published: boolean }[];
  trackings: TrackingOption[];
  leadTrackingId: string | null;
  leadStatusId: string | null;
  registration: Registration;
  notices: Notices;
  playLimit: PlayLimitValue;
  idleSeconds: number;
  isActive: boolean;
  onChange: (changes: RulesChanges) => void;
};

export function RulesTab(props: Props) {
  const { registrationMode, formId, forms, trackings, leadTrackingId, leadStatusId, registration, notices, playLimit, idleSeconds, isActive, onChange } = props;
  const selectedForm = forms.find((form) => form.id === formId);
  const selectedTracking = trackings.find((tracking) => tracking.id === leadTrackingId);
  const [privacyText, setPrivacyText] = useState(registration.privacyText);
  const [contactText, setContactText] = useState(registration.contactText);
  const [title, setTitle] = useState(registration.title);

  const saveRegistration = (changes: Partial<Registration>) => onChange({ extraSettings: { registration: { ...registration, title, privacyText, contactText, ...changes } } });
  const saveTextsOnBlur = () => {
    if (title === registration.title && privacyText === registration.privacyText && contactText === registration.contactText) return;
    saveRegistration({});
  };

  return (
    <div className="max-w-2xl space-y-6">
      <div className="space-y-2">
        <Label>Cadastro antes de jogar</Label>
        <Select value={registrationMode} onValueChange={(value) => onChange({ registrationMode: value as PlayRegistrationModeValue })}>
          <SelectTrigger className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {PLAY_REGISTRATION_MODES.map((mode) => (
              <SelectItem key={mode} value={mode}>
                {PLAY_REGISTRATION_MODE_LABEL[mode]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {registrationMode === "QUICK" ? (
        <div className="space-y-4 rounded-2xl border p-4">
          <p className="text-xs text-muted-foreground">
            O totem pede nome e telefone. Se o telefone já for de um lead da empresa, a jogada entra nesse lead; se não, nasce um lead novo no funil abaixo.
          </p>
          <div className="grid gap-3 md:grid-cols-2">
            <div className="space-y-2">
              <Label>Funil do lead</Label>
              <Select value={leadTrackingId ?? ""} onValueChange={(value) => onChange({ leadTrackingId: value, leadStatusId: null })}>
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="Escolha o funil" />
                </SelectTrigger>
                <SelectContent>
                  {trackings.map((tracking) => (
                    <SelectItem key={tracking.id} value={tracking.id}>
                      {tracking.name}
                      {tracking.hasOfficialNumber ? " · API oficial" : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Coluna</Label>
              <Select value={leadStatusId ?? FIRST_STATUS} onValueChange={(value) => onChange({ leadTrackingId, leadStatusId: value === FIRST_STATUS ? null : value })} disabled={!selectedTracking}>
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={FIRST_STATUS}>Primeira coluna</SelectItem>
                  {(selectedTracking?.statuses ?? []).map((status) => (
                    <SelectItem key={status.id} value={status.id}>
                      {status.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          {!leadTrackingId ? <p className="text-xs text-warning">Escolha o funil, senão o totem mostra “Jogo indisponível”.</p> : null}

          <div className="space-y-2">
            <Label>E-mail</Label>
            <Select value={registration.emailField} onValueChange={(value) => saveRegistration({ emailField: value as Registration["emailField"] })}>
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="hidden">Não pedir</SelectItem>
                <SelectItem value="optional">Pedir (opcional)</SelectItem>
                <SelectItem value="required">Pedir (obrigatório)</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <Label htmlFor="play-reg-title">Título do cadastro</Label>
            <Input id="play-reg-title" value={title} maxLength={80} onChange={(event) => setTitle(event.target.value)} onBlur={saveTextsOnBlur} />
            <Label htmlFor="play-reg-privacy">Aceite da LGPD (obrigatório)</Label>
            <Input id="play-reg-privacy" value={privacyText} maxLength={300} onChange={(event) => setPrivacyText(event.target.value)} onBlur={saveTextsOnBlur} />
            <Label htmlFor="play-reg-contact">Aceite para receber o aviso do prêmio (opcional)</Label>
            <Input id="play-reg-contact" value={contactText} maxLength={200} onChange={(event) => setContactText(event.target.value)} onBlur={saveTextsOnBlur} />
          </div>

          <NoticesSection
            notices={notices}
            leadTrackingId={leadTrackingId}
            hasOfficialNumber={Boolean(selectedTracking?.hasOfficialNumber)}
            onSave={(nextNotices) => onChange({ extraSettings: { notices: nextNotices } })}
          />
        </div>
      ) : null}

      {registrationMode === "FORM" ? (
        <div className="space-y-2">
          <Label>Formulário de cadastro</Label>
          <Select value={formId ?? NO_FORM} onValueChange={(value) => onChange({ formId: value === NO_FORM ? null : value })}>
            <SelectTrigger className="w-full">
              <SelectValue placeholder="Escolha o formulário" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={NO_FORM}>Nenhum</SelectItem>
              {forms.map((form) => (
                <SelectItem key={form.id} value={form.id}>
                  {form.name}
                  {form.published ? "" : " (não publicado)"}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className="text-xs text-muted-foreground">
            O lead entra no funil do formulário, com o aceite da LGPD se o formulário tiver esse campo. Para limitar as jogadas por pessoa, o formulário precisa pedir o telefone.
          </p>
          {!formId ? <p className="text-xs text-warning">Escolha o formulário, senão o totem mostra “Jogo indisponível”.</p> : null}
          {selectedForm && !selectedForm.published ? <p className="text-xs text-warning">Publique o formulário, senão o totem mostra “Jogo indisponível”.</p> : null}
        </div>
      ) : null}

      <div className="space-y-2">
        <Label>Jogadas por pessoa</Label>
        <Select value={playLimit} onValueChange={(value) => onChange({ playLimit: value as PlayLimitValue })}>
          <SelectTrigger className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {PLAY_LIMITS.map((limit) => (
              <SelectItem key={limit} value={limit}>
                {PLAY_LIMIT_LABEL[limit]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {registrationMode === "NONE" && playLimit !== "UNLIMITED" ? <p className="text-xs text-muted-foreground">Sem cadastro não há telefone para contar: cada toque é uma jogada.</p> : null}
      </div>

      <div className="space-y-2">
        <Label htmlFor="play-idle">Voltar ao início depois de (segundos parado)</Label>
        <Input id="play-idle" type="number" min={15} max={600} value={idleSeconds} onChange={(event) => onChange({ idleSeconds: Math.min(600, Math.max(15, Number(event.target.value) || 60)) })} />
      </div>

      <label className="flex items-center gap-3">
        <Switch checked={isActive} onCheckedChange={(checked) => onChange({ isActive: checked })} />
        <span className="text-sm">Jogo ativo (desligado, o totem mostra “Jogo pausado”)</span>
      </label>
    </div>
  );
}
