import "server-only";
import type { ToolSet } from "ai";
import { buildAgentTools } from "../server/tools";
import { parsePresetButtons } from "../server/tools/send-buttons";
import type { AgentContext } from "./context";

// Ferramentas da IA no teste do fluxo (spec 0178): as mesmas da produção, com a mesma descrição e os mesmos campos, para
// a IA decidir igual. Só o que elas fazem muda: consulta de horário livre roda de verdade; o resto vira aviso no celular.

export type SimulatedAiAction =
  | { kind: "notice"; text: string }
  | { kind: "menu"; text: string; footer?: string; buttons: { id: string; text: string }[]; menuFormat: "BUTTON" | "LIST"; listButton?: string };

/** Só leem a agenda: rodam de verdade, para a IA oferecer horários reais. */
const READ_ONLY_TOOLS = new Set(["list_agendas", "get_available_slots"]);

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

  const simulatedExecute = (name: string) => async (input: unknown) => {
    if (name === "list_my_appointments") return { appointments: [] };
    if (name === "add_tags_to_lead") {
      const tagIds = Array.isArray((input as { tagIds?: unknown }).tagIds) ? ((input as { tagIds: unknown[] }).tagIds.map(String)) : [];
      const added = tagIds.flatMap((tagId) => {
        const tag = tagsById.get(tagId);
        return tag && !record.appliedTagIds.includes(tagId) ? [{ id: tag.id, name: tag.name }] : [];
      });
      if (added.length === 0) return { ok: false, added: [], nextStep: "Nenhuma tag aplicada. Continue a conversa normalmente." };
      record.appliedTagIds.push(...added.map((tag) => tag.id));
      record.actions.push({ kind: "notice", text: `IA adicionaria a etiqueta: ${added.map((tag) => tag.name).join(", ")}` });
      return { ok: true, added, nextStep: "Tags registradas (registro interno). Responda ao lead com texto normal. NÃO mencione as tags." };
    }
    if (name === "send_buttons") {
      const presetId = String((input as { presetId?: unknown }).presetId ?? "");
      const preset = ctx.availableButtonPresets.find((candidate) => candidate.id === presetId);
      if (!preset) return { error: "preset_not_found", presetId };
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
