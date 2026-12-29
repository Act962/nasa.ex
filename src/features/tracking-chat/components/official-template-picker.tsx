"use client";

// Escolha de um modelo aprovado da Meta e da variável de cada {{n}} do corpo. Usado pela régua de cobrança
// (spec 0115) e pelo aviso ao ganhar do Órbita Play (spec 0204, RF-18).

import Link from "next/link";
import { ExternalLink, FileText } from "lucide-react";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { WhatsAppTemplateSummary } from "@/app/router/integrations/list-whatsapp-templates";
import { useWhatsAppTemplates } from "@/features/tracking-chat/hooks/use-whatsapp-templates";

const NO_TEMPLATE = "__none__";

/** `hasImageHeader`: o modelo tem imagem no cabeçalho (quem envia precisa mandar o link da imagem). */
export type OfficialTemplateSelection = { name: string; language: string; params: string[]; hasImageHeader?: boolean } | null;
export type OfficialTemplateVariable = { token: string; label: string };
export type OfficialTemplateCategory = "UTILITY" | "MARKETING" | "AUTHENTICATION";

export function OfficialTemplatePicker({
  senderTrackingId,
  value,
  onChange,
  variables,
  suggestedOrder,
  categories,
  title,
  description,
  noneLabel,
  emptyText,
  sends = "text",
}: {
  senderTrackingId: string;
  value: OfficialTemplateSelection;
  onChange: (selection: OfficialTemplateSelection) => void;
  variables: readonly OfficialTemplateVariable[];
  /** Variável sugerida para cada {{n}} ao escolher um modelo, na ordem. */
  suggestedOrder: readonly string[];
  categories: readonly OfficialTemplateCategory[];
  title: string;
  description: string;
  noneLabel: string;
  emptyText: string;
  /** O que a tela sabe enviar além do texto: a imagem do cabeçalho ou o código no botão de copiar. */
  sends?: "text" | "image_header" | "code_button";
}) {
  const { data, isLoading, error } = useWhatsAppTemplates(senderTrackingId);
  const canSend = (template: WhatsAppTemplateSummary) => {
    if (sends === "code_button") return template.hasCodeButton && template.headerType === "NONE";
    if (sends === "image_header" && template.headerType === "IMAGE") return !template.hasButtons;
    return template.sendable;
  };
  const templates = (data?.templates ?? []).filter(
    (template) => categories.includes(template.category as OfficialTemplateCategory) && canSend(template) && template.headerVariableCount === 0,
  );
  const selected = value ? templates.find((template) => template.name === value.name && template.language === value.language) : undefined;
  const selectedKey = value ? `${value.name}::${value.language}` : NO_TEMPLATE;
  const fallbackToken = suggestedOrder[0] ?? variables[0]?.token ?? "";

  function handleTemplateChange(key: string) {
    if (key === NO_TEMPLATE) return onChange(null);
    const template = templates.find((candidate) => `${candidate.name}::${candidate.language}` === key);
    if (!template) return;
    onChange({
      name: template.name,
      language: template.language,
      params: Array.from({ length: template.bodyVariableCount }, (_, index) => suggestedOrder[index] ?? fallbackToken),
      hasImageHeader: template.headerType === "IMAGE",
    });
  }

  function handleParamChange(index: number, token: string) {
    if (!value) return;
    const params = [...value.params];
    params[index] = token;
    onChange({ ...value, params });
  }

  return (
    <div className="space-y-2 rounded-xl border border-border/60 bg-muted/20 p-3">
      <div className="flex items-start justify-between gap-2">
        <div>
          <Label className="text-xs">{title}</Label>
          <p className="text-[11px] text-muted-foreground">{description}</p>
        </div>
        <Link href="/flowastro/campanhas/templates/new" target="_blank" className="inline-flex shrink-0 items-center gap-1 text-[11px] text-info hover:underline">
          Criar modelo <ExternalLink className="size-3" />
        </Link>
      </div>

      {error ? (
        <p className="text-[11px] text-destructive">Não foi possível carregar os modelos: {error.message}</p>
      ) : (
        <Select value={selectedKey} onValueChange={handleTemplateChange} disabled={isLoading}>
          <SelectTrigger className="h-9 w-full text-sm">
            <SelectValue placeholder={isLoading ? "Carregando modelos..." : "Escolha um modelo"} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={NO_TEMPLATE} className="text-sm">
              {noneLabel}
            </SelectItem>
            {templates.map((template) => (
              <SelectItem key={`${template.name}::${template.language}`} value={`${template.name}::${template.language}`} className="text-sm">
                {template.name} · {template.language}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}

      {!isLoading && !error && templates.length === 0 ? <p className="text-[11px] text-muted-foreground">{emptyText}</p> : null}

      {value && !selected && !isLoading ? (
        <p className="text-[11px] text-warning">O modelo &quot;{value.name}&quot; não está mais aprovado neste número. Escolha outro.</p>
      ) : null}

      {selected && value ? (
        <div className="space-y-2">
          <div className="flex items-start gap-2 whitespace-pre-wrap rounded-lg bg-background p-2 text-xs">
            <FileText className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
            {selected.bodyText}
          </div>
          {value.params.map((token, index) => (
            <div key={index} className="flex items-center gap-2">
              <span className="w-12 shrink-0 font-mono text-[11px] text-muted-foreground">{`{{${index + 1}}}`}</span>
              <Select value={token} onValueChange={(nextToken) => handleParamChange(index, nextToken)}>
                <SelectTrigger className="h-8 flex-1 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {variables.map((variable) => (
                    <SelectItem key={variable.token} value={variable.token} className="text-xs">
                      {variable.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}
