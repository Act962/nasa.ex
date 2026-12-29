"use client";

import { useState } from "react";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { OfficialTemplatePicker } from "@/features/tracking-chat/components/official-template-picker";
import { PLAY_NOTICE_VARIABLES, type PlayGameSettings } from "../../lib/play-settings";

// Aviso ao ganhar (spec 0204, RF-18, RF-19). Só vale no cadastro rápido, que tem a caixa de contato.

type Notices = PlayGameSettings["notices"];

const SUGGESTED_ORDER = ["{{nome}}", "{{premio}}", "{{jogo}}", "{{empresa}}"] as const;
const PLAY_TEMPLATE_CATEGORIES = ["UTILITY", "MARKETING"] as const;

export function NoticesSection({
  notices,
  leadTrackingId,
  hasOfficialNumber,
  onSave,
}: {
  notices: Notices;
  leadTrackingId: string | null;
  hasOfficialNumber: boolean;
  onSave: (notices: Notices) => void;
}) {
  const [subject, setSubject] = useState(notices.email.subject);
  const [body, setBody] = useState(notices.email.body);
  const saveEmailTexts = () => {
    if (subject === notices.email.subject && body === notices.email.body) return;
    onSave({ ...notices, email: { ...notices.email, subject, body } });
  };

  return (
    <div className="space-y-4 rounded-2xl border p-4">
      <div>
        <p className="font-medium">Aviso ao ganhar</p>
        <p className="text-xs text-muted-foreground">
          Sai só quando a pessoa ganha um prêmio e marca a caixa de contato. Variáveis: {PLAY_NOTICE_VARIABLES.map((variable) => variable.token).join(", ")}.
        </p>
      </div>

      <div className="space-y-3">
        <label className="flex items-center gap-3">
          <Switch checked={notices.whatsapp.isEnabled} onCheckedChange={(checked) => onSave({ ...notices, whatsapp: { ...notices.whatsapp, isEnabled: checked } })} />
          <span className="text-sm">Enviar pelo WhatsApp (API oficial)</span>
        </label>
        {notices.whatsapp.isEnabled ? (
          !leadTrackingId ? (
            <p className="text-xs text-warning">Escolha o funil do lead acima: o aviso sai pelo número desse funil.</p>
          ) : !hasOfficialNumber ? (
            <p className="text-xs text-warning">O funil escolhido não tem número da API oficial conectado. Sem ele o aviso não sai.</p>
          ) : (
            <OfficialTemplatePicker
              senderTrackingId={leadTrackingId}
              value={notices.whatsapp.templateName && notices.whatsapp.templateLanguage ? { name: notices.whatsapp.templateName, language: notices.whatsapp.templateLanguage, params: notices.whatsapp.templateParams } : null}
              onChange={(selection) =>
                onSave({
                  ...notices,
                  whatsapp: { ...notices.whatsapp, templateName: selection?.name ?? null, templateLanguage: selection?.language ?? null, templateParams: selection?.params ?? [] },
                })
              }
              variables={PLAY_NOTICE_VARIABLES}
              suggestedOrder={SUGGESTED_ORDER}
              categories={PLAY_TEMPLATE_CATEGORIES}
              title="Modelo aprovado da Meta"
              description="A pessoa nunca escreveu para o número, então a Meta só aceita modelo aprovado. Modelo de Marketing é cobrado por mensagem."
              noneLabel="Sem modelo (o aviso não sai)"
              emptyText="Nenhum modelo aprovado neste número. Crie um em Campanhas (aprovação leva de minutos a horas)."
            />
          )
        ) : null}
      </div>

      <div className="space-y-3">
        <label className="flex items-center gap-3">
          <Switch checked={notices.email.isEnabled} onCheckedChange={(checked) => onSave({ ...notices, email: { ...notices.email, subject, body, isEnabled: checked } })} />
          <span className="text-sm">Enviar por e-mail</span>
        </label>
        {notices.email.isEnabled ? (
          <div className="space-y-2">
            <Label htmlFor="play-email-subject">Assunto</Label>
            <Input id="play-email-subject" value={subject} maxLength={150} onChange={(event) => setSubject(event.target.value)} onBlur={saveEmailTexts} />
            <Label htmlFor="play-email-body">Texto</Label>
            <Textarea id="play-email-body" value={body} rows={6} maxLength={4000} onChange={(event) => setBody(event.target.value)} onBlur={saveEmailTexts} />
            <p className="text-xs text-muted-foreground">Precisa do e-mail no cadastro: escolha “opcional” ou “obrigatório” no campo de e-mail acima.</p>
          </div>
        ) : null}
      </div>
    </div>
  );
}
