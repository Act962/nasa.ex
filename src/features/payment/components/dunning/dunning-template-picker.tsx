"use client";

// Modelo aprovado da Meta que o aviso usa fora da janela de 24h (spec 0115, RF-13). Só aparece
// quando o número das cobranças é oficial. Lista os modelos Utilitários enviáveis.

import { OfficialTemplatePicker, type OfficialTemplateSelection } from "@/features/tracking-chat/components/official-template-picker";
import { DUNNING_VARIABLES } from "../../lib/dunning-presets";

// Ordem de sugestão ao escolher um modelo: o que costuma aparecer primeiro numa cobrança.
const SUGGESTED_PARAM_ORDER = ["{{contato}}", "{{descricao}}", "{{valor}}", "{{vencimento}}", "{{link_pagamento}}"];
const DUNNING_CATEGORIES = ["UTILITY"] as const;

export type DunningTemplateSelection = OfficialTemplateSelection;

export function DunningTemplatePicker({
  senderTrackingId,
  value,
  onChange,
}: {
  senderTrackingId: string;
  value: DunningTemplateSelection;
  onChange: (selection: DunningTemplateSelection) => void;
}) {
  return (
    <OfficialTemplatePicker
      senderTrackingId={senderTrackingId}
      value={value}
      onChange={onChange}
      variables={DUNNING_VARIABLES}
      suggestedOrder={SUGGESTED_PARAM_ORDER}
      categories={DUNNING_CATEGORIES}
      title="Fora da janela de 24h (número oficial)"
      description="Com a janela aberta sai o texto acima. Fechada, a Meta só aceita um modelo Utilitário aprovado."
      noneLabel="Sem modelo (o aviso falha fora da janela)"
      emptyText="Nenhum modelo Utilitário aprovado neste número. Crie um em Campanhas (aprovação leva de minutos a horas)."
    />
  );
}
