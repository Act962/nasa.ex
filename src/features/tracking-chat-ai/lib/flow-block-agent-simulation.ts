import "server-only";
import { generateText, tool, type ModelMessage, type ToolSet } from "ai";
import { z } from "zod";
import prisma from "@/lib/prisma";
import { recordUsageEvent } from "@/features/stars/lib/metering";
import { chargeStarsByAction } from "@/features/stars/lib/charge-by-action";
import { AI_AGENT_OUTPUTS, type AiAgentData } from "@/features/attendance-flows/lib/nodes";
import { DISABLED_AI_CAPABILITIES } from "./capabilities";
import { toModelConfig } from "./context";
import { buildBlockTools, describeBlock, effectiveSettings } from "./flow-block-agent";
import { resolveModel } from "./model";
import { buildSystemPrompt } from "./system-prompt";
import { splitForWhatsapp } from "./split-message";

// Agente de IA no simulador do editor do FlowAstro (spec 0178): a mesma IA, as mesmas instruções e saídas do bloco, mas
// a conversa vem do teste e nada é enviado nem gravado no lead. As ferramentas que agiriam fora da conversa (etiqueta,
// agenda, botões) ficam de fora: a IA só conversa, grava os dados do bloco e escolhe a saída.

const MAX_TOOL_STEPS = 6;

export type SimulatedAiTurn =
  | { kind: "error"; reason: string }
  | { kind: "replied"; parts: string[]; exitOutput: string | null; capturedValues: Record<string, string> };

export async function runSimulatedAiFlowBlockTurn(params: {
  organizationId: string;
  trackingId: string;
  leadName: string;
  block: AiAgentData;
  knownValues: Record<string, string>;
  history: ModelMessage[];
}): Promise<SimulatedAiTurn> {
  const [funnelSettings, organization] = await Promise.all([
    params.trackingId ? prisma.aiSettings.findUnique({ where: { trackingId: params.trackingId } }) : Promise.resolve(null),
    prisma.organization.findUnique({ where: { id: params.organizationId }, select: { name: true, starsSuspendedAt: true } }),
  ]);
  const settings = effectiveSettings(params.block, funnelSettings, params.trackingId);
  if (!settings) return { kind: "error", reason: "A IA não está configurada no funil deste número, e o bloco não tem assistente próprio." };
  if (organization?.starsSuspendedAt) return { kind: "error", reason: "Stars suspensas: a IA não responde." };
  // Teste gasta IA de verdade: cobra como uma resposta da IA na conversa, para o teste não virar consumo de graça.
  const charge = await chargeStarsByAction(params.organizationId, "chat_ai_message", { description: "Resposta IA no teste do fluxo de atendimento", appSlug: "chat_ai_message" });
  if (!charge.success) return { kind: "error", reason: "Sem saldo de Stars para a IA responder." };

  const system = [
    buildSystemPrompt({
      settings,
      orgName: organization?.name ?? "",
      leadName: params.leadName,
      hasLeadEmail: false,
      currentTags: [],
      availableTags: [],
      availableButtonPresets: [],
      capabilities: DISABLED_AI_CAPABILITIES,
    }),
    describeBlock(params.block, params.knownValues),
  ].join("\n\n");

  let exitOutput: string | null = null;
  const capturedValues: Record<string, string> = {};
  const tools: ToolSet = {
    ...buildBlockTools(
      params.block,
      (output) => {
        exitOutput = output;
      },
      (name, value) => {
        capturedValues[name] = value;
      },
    ),
    // O prompt geral da IA cita a passagem para humano; no bloco, quem faz isso é a saída "Pediu atendente".
    transfer_to_human: tool({
      description: "Passa o atendimento para uma pessoa da equipe.",
      inputSchema: z.object({ reason: z.string().max(200).optional() }),
      execute: async () => {
        exitOutput = AI_AGENT_OUTPUTS.wantsHuman;
        return { ok: true };
      },
    }),
  };
  const messages: ModelMessage[] = params.history.length > 0 ? params.history : [{ role: "user", content: "(o cliente acabou de chegar nesta etapa)" }];

  const resolved = await resolveModel(toModelConfig(settings));
  const result = await generateText({
    model: resolved.model,
    system,
    tools,
    messages,
    stopWhen: ({ steps }) => steps.length >= MAX_TOOL_STEPS || exitOutput !== null,
  }).catch((error: unknown) => {
    console.error("[flow-block-agent-simulation] generateText failed", error);
    return null;
  });
  if (!result) return { kind: "error", reason: "A IA não respondeu (falha no provedor)." };

  const inputTokens = result.usage?.inputTokens ?? 0;
  const outputTokens = result.usage?.outputTokens ?? 0;
  await recordUsageEvent({
    organizationId: params.organizationId,
    kind: "LLM",
    action: "chat_ai_message",
    appSlug: "nasachat",
    feature: "attendance-flow.simulator",
    provider: resolved.provider === "NASA_DEFAULT" ? undefined : resolved.provider.toLowerCase(),
    modelId: resolved.modelId,
    usingCustomKey: resolved.usingCustom,
    tokens: { inputTokens, outputTokens, totalTokens: result.usage?.totalTokens ?? inputTokens + outputTokens },
    trackingId: params.trackingId || undefined,
  }).catch((error: unknown) => console.error("[flow-block-agent-simulation] usage event failed", error));

  const replyText = result.text.trim();
  return { kind: "replied", parts: replyText ? splitForWhatsapp(replyText) : [], exitOutput, capturedValues };
}
