"use client";

import { useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { AlertTriangleIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { GUIDE_ANCHORS } from "@/features/astro-guides/lib/anchors";
import { useWhatsAppTemplates } from "@/features/tracking-chat/hooks/use-whatsapp-templates";
import { useQueryTrackings } from "@/features/trackings/hooks/use-trackings";
import type { AgendaClientMessageKind } from "@/generated/prisma/enums";
import {
  BEFORE_START_KINDS,
  CLIENT_MESSAGE_DEFINITIONS,
  CLIENT_MESSAGE_VARIABLES,
  MINUTES_BEFORE_OPTIONS,
  SAMPLE_CLIENT_MESSAGE_VALUES,
  renderClientMessage,
} from "../lib/client-messages";
import { useAgendaClientMessages, useSaveAgendaClientMessage } from "../hooks/use-agenda-client-messages";
import { useUpdateAgenda } from "../hooks/use-agenda";

// Mensagens automáticas ao cliente (spec 0185, RF-1 a RF-5 e RF-13): lista com liga/desliga e um editor por vez.

interface ClientMessageValue {
  kind: AgendaClientMessageKind;
  isEnabled: boolean;
  minutesBefore: number | null;
  text: string;
  templateName: string | null;
  templateLanguage: string | null;
  templateParams: string[];
}

const MAX_TEXT_LENGTH = 1000;
const NO_TEMPLATE = "__none__";
const DEFAULT_TEMPLATE_PARAMS = ["nome", "data_hora", "agenda", "link_remarcar"];

function describeTiming(message: ClientMessageValue): string {
  if (!BEFORE_START_KINDS.includes(message.kind)) return "Na hora";
  return MINUTES_BEFORE_OPTIONS.find((option) => option.minutes === message.minutesBefore)?.label ?? "Antes do horário";
}

function summarize(message: ClientMessageValue): string {
  if (!message.isEnabled) return "Desligada";
  return `${describeTiming(message)} · ${CLIENT_MESSAGE_DEFINITIONS[message.kind].description.replace(/^Na hora · /, "")}`;
}

export function ClientMessages({ agendaId }: { agendaId: string }) {
  const { data, isLoading } = useAgendaClientMessages(agendaId);
  const saveMessage = useSaveAgendaClientMessage();
  const [openKind, setOpenKind] = useState<AgendaClientMessageKind | null>(null);

  if (isLoading || !data) {
    return (
      <div className="flex justify-center py-10">
        <Spinner />
      </div>
    );
  }

  const save = (message: ClientMessageValue, successText: string, onSaved?: () => void) =>
    saveMessage.mutate(
      { agendaId, ...message },
      {
        onSuccess: () => {
          toast.success(successText);
          onSaved?.();
        },
        onError: (error) => toast.error(error.message || "Não foi possível salvar a mensagem"),
      },
    );

  const isOfficial = data.whatsapp?.isOfficial ?? false;

  return (
    <div className="space-y-3">
      {!data.whatsapp?.isConnected && <WhatsAppFunnelNotice agendaId={agendaId} currentTrackingId={data.trackingId} />}
      {data.isAiReminderEnabled && (
        <Notice>O lembrete da IA do atendimento está ligado neste funil. Se ligar o Lembrete aqui também, o cliente pode receber dois.</Notice>
      )}
      <Card className="gap-0 overflow-hidden bg-transparent p-0" data-guide={GUIDE_ANCHORS.agendaClientMessages.id}>
        {data.messages.map((message) => {
          const definition = CLIENT_MESSAGE_DEFINITIONS[message.kind];
          const isOpen = openKind === message.kind;
          return (
            <div key={message.kind} className="border-b last:border-b-0">
              <div className={cn("flex items-center gap-3 px-4 py-3", isOpen && "bg-muted/40")}>
                <Switch
                  checked={message.isEnabled}
                  disabled={saveMessage.isPending}
                  aria-label={`Ligar ${definition.label}`}
                  onCheckedChange={(isEnabled) =>
                    save({ ...message, isEnabled }, `"${definition.label}" ${isEnabled ? "ligada" : "desligada"}`)
                  }
                />
                <div className="min-w-0 flex-1">
                  <p className={cn("text-sm font-medium", !message.isEnabled && "text-muted-foreground")}>{definition.label}</p>
                  <p className="truncate text-xs text-muted-foreground">{summarize(message)}</p>
                </div>
                <Button type="button" variant="outline" size="sm" onClick={() => setOpenKind(isOpen ? null : message.kind)}>
                  {isOpen ? "Fechar" : "Editar"}
                </Button>
              </div>
              {isOpen && (
                <MessageEditor
                  initial={message}
                  isOfficial={isOfficial}
                  trackingId={data.trackingId}
                  isSaving={saveMessage.isPending}
                  onCancel={() => setOpenKind(null)}
                  onSave={(edited) => save(edited, "Mensagem salva", () => setOpenKind(null))}
                />
              )}
            </div>
          );
        })}
      </Card>
    </div>
  );
}

/** Sem WhatsApp no funil, oferece trocar o funil da agenda por um que tenha (mesmo efeito da aba Funil). */
function WhatsAppFunnelNotice({ agendaId, currentTrackingId }: { agendaId: string; currentTrackingId: string }) {
  const { trackings, isLoading } = useQueryTrackings();
  const updateAgenda = useUpdateAgenda();
  const [selectedTrackingId, setSelectedTrackingId] = useState("");
  const [isConfirming, setIsConfirming] = useState(false);

  const trackingsWithWhatsApp = trackings.filter(
    (tracking) =>
      tracking.id !== currentTrackingId &&
      tracking.whatsappInstance &&
      (tracking.whatsappInstance.provider === "META_CLOUD" || tracking.whatsappInstance.status === "CONNECTED"),
  );
  const selectedTracking = trackingsWithWhatsApp.find((tracking) => tracking.id === selectedTrackingId);

  const changeFunnel = () =>
    updateAgenda.mutate(
      { agendaId, trackingId: selectedTrackingId },
      {
        onSuccess: () => {
          setIsConfirming(false);
          setSelectedTrackingId("");
        },
        onError: (error) => toast.error(error.message || "Não foi possível trocar o funil"),
      },
    );

  return (
    <div className="space-y-3 rounded-lg border border-warning/30 bg-warning/10 px-3 py-3 text-sm">
      <div className="flex items-start gap-2 text-warning">
        <AlertTriangleIcon className="mt-0.5 size-4 shrink-0" />
        <span>O funil desta agenda não tem WhatsApp conectado: as mensagens não vão sair.</span>
      </div>
      {isLoading ? null : trackingsWithWhatsApp.length === 0 ? (
        <p className="pl-6 text-xs text-muted-foreground">Nenhum outro funil seu tem WhatsApp conectado. Conecte um número no funil para as mensagens saírem.</p>
      ) : (
        <div className="space-y-2 pl-6">
          <p className="text-xs text-muted-foreground">Trocar a agenda para um funil com WhatsApp:</p>
          <div className="flex flex-wrap items-center gap-2">
            <Select
              value={selectedTrackingId}
              onValueChange={(trackingId) => {
                setSelectedTrackingId(trackingId);
                setIsConfirming(false);
              }}
            >
              <SelectTrigger className="h-8 w-64 bg-background">
                <SelectValue placeholder="Escolha o funil" />
              </SelectTrigger>
              <SelectContent>
                {trackingsWithWhatsApp.map((tracking) => (
                  <SelectItem key={tracking.id} value={tracking.id}>
                    {tracking.name}
                    {tracking.whatsappInstance?.provider === "META_CLOUD" ? " · oficial" : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {!isConfirming ? (
              <Button type="button" size="sm" variant="outline" disabled={!selectedTracking} onClick={() => setIsConfirming(true)}>
                Usar este funil
              </Button>
            ) : (
              <>
                <Button type="button" size="sm" disabled={updateAgenda.isPending} onClick={changeFunnel}>
                  Confirmar troca
                </Button>
                <Button type="button" size="sm" variant="ghost" disabled={updateAgenda.isPending} onClick={() => setIsConfirming(false)}>
                  Cancelar
                </Button>
              </>
            )}
          </div>
          {isConfirming && selectedTracking && (
            <p className="text-xs text-muted-foreground">
              Novos agendamentos passam a cair em <strong>{selectedTracking.name}</strong>. A coluna inicial, as colunas das regras e as etiquetas da
              aba Funil são limpas: confira a aba Funil depois.
            </p>
          )}
        </div>
      )}
    </div>
  );
}

function Notice({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex items-start gap-2 rounded-lg border border-warning/30 bg-warning/10 px-3 py-2 text-sm text-warning">
      <AlertTriangleIcon className="mt-0.5 size-4 shrink-0" />
      <span>{children}</span>
    </div>
  );
}

function MessageEditor(props: {
  initial: ClientMessageValue;
  isOfficial: boolean;
  trackingId: string;
  isSaving: boolean;
  onCancel: () => void;
  onSave: (message: ClientMessageValue) => void;
}) {
  const [draft, setDraft] = useState<ClientMessageValue>(props.initial);
  const textRef = useRef<HTMLTextAreaElement | null>(null);
  const isBeforeStart = BEFORE_START_KINDS.includes(draft.kind);
  const preview = useMemo(() => renderClientMessage(draft.text, SAMPLE_CLIENT_MESSAGE_VALUES), [draft.text]);
  const isTextEmpty = draft.text.trim().length === 0;

  const insertVariable = (key: string) => {
    const token = `{${key}}`;
    if (draft.text.length + token.length > MAX_TEXT_LENGTH) return;
    const textarea = textRef.current;
    const position = textarea?.selectionStart ?? draft.text.length;
    setDraft({ ...draft, text: `${draft.text.slice(0, position)}${token}${draft.text.slice(position)}` });
    const caret = position + token.length;
    requestAnimationFrame(() => {
      textarea?.focus();
      textarea?.setSelectionRange(caret, caret);
    });
  };

  return (
    <div className="grid gap-4 border-t bg-muted/40 px-4 pb-4 pt-3 md:grid-cols-[1fr_260px] md:pl-[60px]">
      <div className="space-y-3">
        {isBeforeStart && (
          <div className="space-y-1.5">
            <p className="text-xs text-muted-foreground">Quando</p>
            <div className="flex flex-wrap gap-1.5">
              {MINUTES_BEFORE_OPTIONS.map((option) => (
                <Button
                  key={option.minutes}
                  type="button"
                  size="sm"
                  variant={draft.minutesBefore === option.minutes ? "default" : "outline"}
                  className="h-7 rounded-full px-3 text-xs"
                  onClick={() => setDraft({ ...draft, minutesBefore: option.minutes })}
                >
                  {option.label}
                </Button>
              ))}
            </div>
          </div>
        )}
        <div className="space-y-1.5">
          <Textarea
            ref={textRef}
            rows={4}
            maxLength={MAX_TEXT_LENGTH}
            value={draft.text}
            onChange={(event) => setDraft({ ...draft, text: event.target.value })}
          />
          <div className="flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
            <span>Clique para inserir:</span>
            {CLIENT_MESSAGE_VARIABLES.map((variable) => (
              <button
                key={variable.key}
                type="button"
                title={variable.label}
                className="rounded px-1 font-mono text-primary hover:bg-primary/10"
                onClick={() => insertVariable(variable.key)}
              >
                {`{${variable.key}}`}
              </button>
            ))}
          </div>
        </div>
        {props.isOfficial && <TemplatePicker draft={draft} trackingId={props.trackingId} onChange={setDraft} />}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={props.onCancel}>
            Cancelar
          </Button>
          <Button type="button" disabled={props.isSaving || isTextEmpty} onClick={() => props.onSave(draft)}>
            {props.isSaving && <Spinner />}
            Salvar
          </Button>
        </div>
      </div>
      <div className="space-y-2">
        <p className="text-xs text-muted-foreground">Como o cliente vê</p>
        <div className="whitespace-pre-line rounded-xl rounded-br-sm bg-success/15 px-3 py-2 text-sm leading-relaxed">{preview || " "}</div>
      </div>
    </div>
  );
}

function TemplatePicker(props: { draft: ClientMessageValue; trackingId: string; onChange: (message: ClientMessageValue) => void }) {
  const { data, isLoading, error } = useWhatsAppTemplates(props.trackingId);
  const templates = (data?.templates ?? []).filter((template) => template.flowSendable && template.headerVariableCount === 0);
  const selectedKey = props.draft.templateName ? `${props.draft.templateName}::${props.draft.templateLanguage}` : NO_TEMPLATE;
  const selected = templates.find((template) => `${template.name}::${template.language}` === selectedKey);

  const selectTemplate = (key: string) => {
    if (key === NO_TEMPLATE) {
      props.onChange({ ...props.draft, templateName: null, templateLanguage: null, templateParams: [] });
      return;
    }
    const template = templates.find((candidate) => `${candidate.name}::${candidate.language}` === key);
    if (!template) return;
    props.onChange({
      ...props.draft,
      templateName: template.name,
      templateLanguage: template.language,
      templateParams: DEFAULT_TEMPLATE_PARAMS.slice(0, template.bodyVariableCount),
    });
  };

  const setParam = (index: number, key: string) => {
    const templateParams = [...props.draft.templateParams];
    templateParams[index] = key;
    props.onChange({ ...props.draft, templateParams });
  };

  return (
    <div className="space-y-2 rounded-lg border bg-background/40 p-3">
      <p className="text-xs text-muted-foreground">
        Conversa fechada há mais de 24 h: no WhatsApp oficial só sai um modelo aprovado da Meta.
      </p>
      {error ? (
        <p className="text-xs text-destructive">Não foi possível ler os modelos da Meta.</p>
      ) : (
        <Select value={selectedKey} onValueChange={selectTemplate} disabled={isLoading}>
          <SelectTrigger className="w-full" size="sm">
            <SelectValue placeholder={isLoading ? "Carregando modelos..." : "Escolha o modelo"} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={NO_TEMPLATE}>Sem modelo (não envia com a conversa fechada)</SelectItem>
            {templates.map((template) => (
              <SelectItem key={`${template.name}::${template.language}`} value={`${template.name}::${template.language}`}>
                {template.name} · {template.language}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
      {selected && (
        <div className="space-y-1.5">
          <p className="line-clamp-3 text-xs text-muted-foreground">{selected.bodyText}</p>
          {Array.from({ length: selected.bodyVariableCount }, (_, index) => (
            <div key={index} className="flex items-center gap-2 text-xs">
              <Badge variant="outline" className="font-mono">{`{{${index + 1}}}`}</Badge>
              <Select value={props.draft.templateParams[index] ?? ""} onValueChange={(key) => setParam(index, key)}>
                <SelectTrigger className="h-7 flex-1" size="sm">
                  <SelectValue placeholder="Escolha o valor" />
                </SelectTrigger>
                <SelectContent>
                  {CLIENT_MESSAGE_VARIABLES.map((variable) => (
                    <SelectItem key={variable.key} value={variable.key}>
                      {variable.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          ))}
        </div>
      )}
      {!isLoading && !error && templates.length === 0 && (
        <p className="text-xs text-muted-foreground">Nenhum modelo aprovado. Crie um em Campanhas → Modelos.</p>
      )}
    </div>
  );
}
