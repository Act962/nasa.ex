import "server-only";
import type { ToolSet } from "ai";
import { buildAgentTools } from "../server/tools";
import { buildPublicFormUrl } from "@/features/form/lib/public-form-url";
import { hasPlaceholderText } from "@/features/workflows/lib/placeholder-text";
import { parsePresetButtons } from "../server/tools/send-buttons";
import type { AgentContext } from "./context";

// Ferramentas da IA no teste do fluxo (spec 0178): as mesmas da produção, com a mesma descrição e os mesmos campos, para
// a IA decidir igual. Só o que elas fazem muda: consulta de horário livre roda de verdade; o resto vira aviso no celular.

export type SimulatedAiAction =
  | { kind: "notice"; text: string }
  | { kind: "menu"; text: string; footer?: string; buttons: { id: string; text: string }[]; menuFormat: "BUTTON" | "LIST"; listButton?: string };

/** Só leem (agenda e saldo do Star Friends): rodam de verdade, para a IA responder com dados reais. */
const READ_ONLY_TOOLS = new Set(["list_agendas", "get_available_slots", "get_star_friends_balance"]);

const EXAMPLE_RECORDS_LINK = "https://link-das-fichas-do-cliente.teste";

const ACTION_LABELS: Record<string, string> = {
  book_appointment: "marcaria o horário",
  cancel_my_appointment: "cancelaria a consulta do cliente",
  reschedule_my_appointment: "remarcaria a consulta do cliente",
  stop_my_reminders: "pararia os lembretes do cliente",
  send_audio: "mandaria um áudio",
  send_document: "mandaria um documento",
};

const SIMULATED_RESULT = {
  ok: true,
  simulated: true,
  nextStep: "Teste do fluxo: a ação não foi executada de verdade. Responda ao cliente como se tivesse dado certo.",
};

function describeInput(input: unknown): string {
  if (!input || typeof input !== "object") return "";
  const text = Object.entries(input as Record<string, unknown>)
    .filter(([, value]) => value !== undefined && value !== null && value !== "")
    .map(([name, value]) => `${name}: ${typeof value === "object" ? JSON.stringify(value) : String(value)}`)
    .join(", ");
  return text ? ` (${text.slice(0, 200)})` : "";
}

export function buildSimulatedAgentTools(ctx: AgentContext, record: { actions: SimulatedAiAction[]; appliedTagIds: string[] }): ToolSet {
  // Quem passa para a equipe é a saída "Pediu atendente" do bloco, como no bloco real.
  const { transfer_to_human: _transferToHuman, ...realTools } = buildAgentTools(ctx);
  const tagsById = new Map(ctx.availableTags.map((tag) => [tag.id, tag]));
  const leadTagIds = new Set(ctx.lead.leadTags.map((leadTag) => leadTag.tagId));

  const simulatedExecute = (name: string) => async (input: unknown) => {
    if (name === "list_my_appointments") return { appointments: [] };
    if (name === "add_tags_to_lead") {
      const tagIds = Array.isArray((input as { tagIds?: unknown }).tagIds) ? ((input as { tagIds: unknown[] }).tagIds.map(String)) : [];
      // Como a ferramenta real: etiqueta que o cliente já tem volta em `alreadyApplied`, sem aviso de novo.
      const alreadyApplied = tagIds.filter((tagId) => tagsById.has(tagId) && (leadTagIds.has(tagId) || record.appliedTagIds.includes(tagId)));
      const added = tagIds.flatMap((tagId) => {
        const tag = tagsById.get(tagId);
        return tag && !alreadyApplied.includes(tagId) ? [{ id: tag.id, name: tag.name }] : [];
      });
      if (added.length === 0) return { ok: false, added: [], alreadyApplied, nextStep: "Nenhuma tag aplicada. Continue a conversa normalmente." };
      record.appliedTagIds.push(...added.map((tag) => tag.id));
      record.actions.push({ kind: "notice", text: `IA adicionaria a etiqueta: ${added.map((tag) => tag.name).join(", ")}` });
      return { ok: true, added, alreadyApplied, nextStep: "Tags registradas (registro interno). Responda ao lead com texto normal. NÃO mencione as tags." };
    }
    if (name === "get_form_link") {
      // O link do formulário é real; só não leva os dados do cliente preenchidos, porque o cliente do teste não existe.
      const formId = String((input as { formId?: unknown }).formId ?? "");
      const form = ctx.capabilities.forms.formIds.includes(formId) ? ctx.availableForms.find((candidate) => candidate.id === formId) : undefined;
      if (!form) return { error: "Formulário indisponível." };
      record.actions.push({ kind: "notice", text: `IA mandaria o link do formulário "${form.name}"; no atendimento real ele abre com os dados do cliente preenchidos.` });
      return { formName: form.name, link: buildPublicFormUrl({ formId: form.id }) };
    }
    if (name === "get_my_records_link") {
      record.actions.push({ kind: "notice", text: "IA mandaria o link das fichas do cliente. No teste vai um link de exemplo." });
      return { link: EXAMPLE_RECORDS_LINK };
    }
    if (name === "send_my_pix") {
      // O cliente do teste não tem ficha: é a mesma resposta da produção para quem não deve nada.
      record.actions.push({ kind: "notice", text: "IA procuraria uma ficha com valor em aberto para mandar o PIX; o cliente do teste não tem nenhuma." });
      return { error: "Este cliente não tem ficha com valor em aberto." };
    }
    if (name === "send_buttons") {
      const presetId = String((input as { presetId?: unknown }).presetId ?? "");
      const preset = ctx.availableButtonPresets.find((candidate) => candidate.id === presetId);
      if (!preset) return { error: "preset_not_found", presetId };
      // Mesma barreira da produção (spec 0097): menu com texto de exemplo do modelo não sai.
      if (hasPlaceholderText([preset.bodyText, preset.footerText])) {
        record.actions.push({ kind: "notice", text: "IA tentou mandar um menu salvo ainda com texto de exemplo; no WhatsApp ele não seria enviado." });
        return { error: "preset_has_placeholder_text", presetId };
      }
      const buttons = parsePresetButtons(preset.buttons).map((button) => ({ id: button.id, text: button.text }));
      if (buttons.length === 0) return { error: "preset_has_no_buttons", presetId };
      record.actions.push({
        kind: "menu",
        text: preset.bodyText,
        footer: preset.footerText ?? undefined,
        buttons,
        menuFormat: preset.menuFormat === "LIST" ? "LIST" : "BUTTON",
        listButton: preset.listButton ?? undefined,
      });
      return { ok: true, sent: true };
    }
    record.actions.push({ kind: "notice", text: `IA ${ACTION_LABELS[name] ?? `usaria a ferramenta "${name}"`}${describeInput(input)}` });
    return SIMULATED_RESULT;
  };

  return Object.fromEntries(
    Object.entries(realTools).map(([name, realTool]) => [name, READ_ONLY_TOOLS.has(name) ? realTool : { ...realTool, execute: simulatedExecute(name) }]),
  ) as ToolSet;
}
