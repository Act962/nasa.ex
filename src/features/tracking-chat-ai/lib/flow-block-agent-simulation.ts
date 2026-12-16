import "server-only";
import { generateText, tool, type ModelMessage, type ToolSet } from "ai";
import { z } from "zod";
import prisma from "@/lib/prisma";
import { recordUsageEvent } from "@/features/stars/lib/metering";
import { chargeStarsByAction } from "@/features/stars/lib/charge-by-action";
import { hasStarsCredit } from "@/features/stars/lib/stars-credit";
import { hasProductCheckCoordinator } from "@/features/nerp-catalog/lib/approvals/product-check";
import { getActiveProgram } from "@/features/star-friends/lib/program";
import { AI_AGENT_OUTPUTS, isSilentExit, type AiAgentData } from "@/features/attendance-flows/lib/nodes";
import { loadAttendanceKnowledgeBlock } from "./attendance-knowledge";
import { mergeBlockCapabilities, parseAiCapabilities } from "./capabilities";
import { loadAgendaAndFormCatalog, loadAvailableButtonPresets, loadAvailableTags, toModelConfig, type AgentContext } from "./context";
import { buildBlockTools, describeBlock, effectiveSettings } from "./flow-block-agent";
import { resolveModel } from "./model";
import { buildSimulatedAgentTools, type SimulatedAiAction } from "./simulated-agent-tools";
import { buildSystemPrompt } from "./system-prompt";
import { splitForWhatsapp } from "./split-message";
import { generateMissingReply, replyTextOfSteps } from "./reply-text";

// Agente de IA no simulador do editor do FlowAstro (spec 0178): a mesma IA, o mesmo catálogo do funil (etiquetas, menus,
// agendas, formulários) e as mesmas instruções e saídas do bloco. A conversa vem do teste e nada é enviado nem gravado:
// as ferramentas que agiriam fora da conversa viram aviso (ver simulated-agent-tools.ts).

const MAX_TOOL_STEPS = 6;

export type SimulatedAiTurn =
  | { kind: "error"; reason: string; capturedValues?: Record<string, string> }
  | { kind: "replied"; parts: string[]; exitOutput: string | null; capturedValues: Record<string, string>; actions: SimulatedAiAction[]; appliedTagIds: string[] };

export async function runSimulatedAiFlowBlockTurn(params: {
  organizationId: string;
  trackingId: string;
  lead: { name: string; phone: string; email: string; tags: { id: string; name: string }[] };
  block: AiAgentData;
  knownValues: Record<string, string>;
  history: ModelMessage[];
}): Promise<SimulatedAiTurn> {
  const { organizationId, trackingId } = params;
  const [funnelSettings, organization, availableTags, funnelButtonPresets, starFriendsProgram, hasProductCheck] = await Promise.all([
    trackingId ? prisma.aiSettings.findUnique({ where: { trackingId } }) : Promise.resolve(null),
    prisma.organization.findUnique({ where: { id: organizationId }, select: { id: true, name: true } }),
    trackingId ? loadAvailableTags(organizationId, trackingId) : Promise.resolve([]),
    trackingId ? loadAvailableButtonPresets(trackingId) : Promise.resolve([]),
    getActiveProgram(organizationId),
    hasProductCheckCoordinator(organizationId).catch(() => false),
  ]);
  const settings = effectiveSettings(params.block, funnelSettings, trackingId);
  if (!settings || !organization) return { kind: "error", reason: "A IA não está configurada no funil deste número, e o bloco não tem assistente próprio." };
  if (!(await hasStarsCredit(organizationId))) return { kind: "error", reason: "Sem saldo de Stars para a IA responder." };

  const funnelCapabilities = parseAiCapabilities(funnelSettings?.capabilities);
  const blockCapabilities = params.block.assistant?.capabilities;
  const capabilities = blockCapabilities ? mergeBlockCapabilities(funnelCapabilities, blockCapabilities) : funnelCapabilities;
  const { availableAgendas, availableForms } = await loadAgendaAndFormCatalog(organizationId, capabilities);
  // Igual ao bloco real: os menus da aba "Botões" do funil não entram numa etapa com assistente próprio.
  const availableButtonPresets = params.block.assistant ? [] : funnelButtonPresets;
  const currentTags = params.lead.tags.map((tag) => ({ id: tag.id, leadId: "simulacao", tagId: tag.id, createdAt: new Date(), tag }));

  const ctx: AgentContext = {
    trackingId,
    organizationId,
    lead: {
      id: "simulacao",
      name: params.lead.name,
      phone: params.lead.phone,
      email: params.lead.email || null,
      description: null,
      statusFlow: "ACTIVE",
      isActive: true,
      source: "DEFAULT",
      temperature: "COLD",
      trackingId,
      leadTags: currentTags,
    },
    conversation: { id: "simulacao", remoteJid: "", trackingId, isActive: true },
    settings,
    instance: null,
    organization,
    history: params.history,
    availableTags,
    availableButtonPresets,
    trigger: "inbound",
    idleMinutes: undefined,
    modelConfig: toModelConfig(settings),
    catalogOrder: null,
    hasProductCheck,
    starFriendsProgramName: starFriendsProgram?.name ?? null,
    capabilities,
    availableAgendas,
    upcomingAppointments: [],
    availableForms,
    isLastInboundAudio: false,
  };

  const knowledgeBlock = await loadAttendanceKnowledgeBlock({
    organizationId,
    knowledgeIds: capabilities.knowledgeIds,
    focus: { tagNames: params.lead.tags.map((tag) => tag.name), recentText: "" },
  }).catch(() => null);
  const system = [
    buildSystemPrompt({
      settings,
      orgName: organization.name,
      leadName: params.lead.name,
      hasLeadEmail: Boolean(params.lead.email.trim()),
      currentTags,
      availableTags,
      availableButtonPresets,
      availableAgendas,
      upcomingAppointments: [],
      availableForms,
      capabilities,
    }),
    knowledgeBlock ?? "",
    describeBlock(params.block, params.knownValues),
  ]
    .filter(Boolean)
    .join("\n\n");

  let exitOutput: string | null = null;
  const capturedValues: Record<string, string> = {};
  const record = { actions: [] as SimulatedAiAction[], appliedTagIds: [] as string[] };
  const tools: ToolSet = {
    ...buildSimulatedAgentTools(ctx, record),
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

  const resolved = await resolveModel(ctx.modelConfig);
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
  // Teste gasta IA de verdade: cobra como uma resposta da IA na conversa, só depois que a IA respondeu.
  await chargeStarsByAction(organizationId, "chat_ai_message", { description: "Resposta IA no teste do fluxo de atendimento", appSlug: "chat_ai_message" });

  let replyText = replyTextOfSteps(result.steps);
  let missingReplyTokens = { inputTokens: 0, outputTokens: 0 };
  // Mesmo caminho da produção: só gravou dados e não escreveu nem saiu da etapa, pede a mensagem ao cliente.
  if (!replyText && exitOutput === null) {
    const missingReply = await generateMissingReply({ model: resolved.model, system, tools, messages, responseMessages: result.response.messages }).catch((error: unknown) => {
      console.error("[flow-block-agent-simulation] missing reply failed", error);
      return null;
    });
    if (missingReply) {
      replyText = missingReply.text;
      missingReplyTokens = { inputTokens: missingReply.inputTokens, outputTokens: missingReply.outputTokens };
    }
  }

  const turnInputTokens = result.totalUsage?.inputTokens ?? 0;
  const turnOutputTokens = result.totalUsage?.outputTokens ?? 0;
  const inputTokens = turnInputTokens + missingReplyTokens.inputTokens;
  const outputTokens = turnOutputTokens + missingReplyTokens.outputTokens;
  await recordUsageEvent({
    organizationId,
    kind: "LLM",
    action: "chat_ai_message",
    appSlug: "nasachat",
    feature: "attendance-flow.simulator",
    provider: resolved.provider === "NASA_DEFAULT" ? undefined : resolved.provider.toLowerCase(),
    modelId: resolved.modelId,
    usingCustomKey: resolved.usingCustom,
    tokens: { inputTokens, outputTokens, totalTokens: (result.totalUsage?.totalTokens ?? turnInputTokens + turnOutputTokens) + missingReplyTokens.inputTokens + missingReplyTokens.outputTokens },
    trackingId: trackingId || undefined,
  }).catch((error: unknown) => console.error("[flow-block-agent-simulation] usage event failed", error));

  if (!replyText && exitOutput === null) return { kind: "error", reason: "A IA usou as ferramentas e não escreveu resposta ao cliente.", capturedValues };
  // A foto do celular de teste não tem arquivo: sem este aviso, a resposta parece a da produção, que leria o conteúdo.
  const lastClientMessage = params.history.filter((message) => message.role === "user").at(-1);
  if (capabilities.readClientFiles && typeof lastClientMessage?.content === "string" && lastClientMessage.content.includes("📷")) {
    record.actions.push({ kind: "notice", text: "No teste a foto não tem arquivo. No atendimento real, a IA leria a foto ou o PDF antes de responder." });
  }
  const parts = !replyText || isSilentExit(params.block, exitOutput) ? [] : capabilities.singleMessageReply ? [replyText] : splitForWhatsapp(replyText);
  return { kind: "replied", parts, exitOutput, capturedValues, actions: record.actions, appliedTagIds: record.appliedTagIds };
}
