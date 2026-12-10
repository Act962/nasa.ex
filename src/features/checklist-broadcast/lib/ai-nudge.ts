import "server-only";
import { generateText } from "ai";
import { resolveAiFor } from "@/features/ia/server/resolve-ai-for";
import { recordAiUsage } from "@/features/ia/server/record-ai-usage";
import { chargeStarsByAction } from "@/features/stars/lib/charge-by-action";
import { AGENT_STARS_ACTIONS } from "@/features/workflows/lib/agent-stars-actions";
import type {
  ChecklistAudience,
  ChecklistSnapshot,
  ChecklistSummary,
  PendingAssignment,
} from "./checklist-message";
import {
  type MentionablePerson,
  buildFallbackNudge,
  describePendingForPrompt,
} from "./nudge-message";

const MAX_OUTPUT_TOKENS = 400;
const AI_RESOURCE_ID = "workspace.checklist-nudge";
const AI_MODEL_ID = "gpt-4.1-mini";

const TEAM_SYSTEM_PROMPT = [
  "Você escreve a cobrança que vai num grupo de WhatsApp da equipe, logo abaixo do checklist de uma demanda.",
  "Para cada pessoa com item atrasado ou vencendo, escreva um parágrafo curto citando o item e o prazo, e peça a finalização.",
  "Cite as pessoas SOMENTE pelo marcador entre colchetes duplos que vier na lista (ex.: [[P1]]), exatamente como está escrito. Nunca escreva o nome no lugar do marcador.",
  "Item sem responsável: pergunte quem assume.",
  "Tom: cordial e direto, de colega para colega. Sem saudação longa, sem assinatura.",
  "Use *negrito* só no nome do item. Português brasileiro. No máximo 700 caracteres.",
  "Use só os dados fornecidos; não invente itens, datas nem justificativas.",
].join("\n");

const CLIENT_SYSTEM_PROMPT = [
  "Você escreve uma atualização curta para o grupo de WhatsApp de um cliente, logo abaixo do checklist da demanda.",
  "Resuma o que já foi concluído e diga que as demais etapas seguem em produção.",
  "Se houver previsão de entrega, reforce a data.",
  "NUNCA cite nomes de pessoas da equipe, atrasos, a palavra 'venceu' ou 'atrasado', nem cobranças internas.",
  "Tom: cordial e profissional. Duas ou três frases. Português brasileiro. No máximo 400 caracteres.",
  "Use só os dados fornecidos; não prometa nada além da data informada.",
].join("\n");

function buildTeamPrompt(params: {
  snapshot: ChecklistSnapshot;
  pending: PendingAssignment[];
  people: MentionablePerson[];
  actionDueLabel: string | null;
}): string {
  const attention = params.pending.filter(
    (assignment) =>
      assignment.status === "overdue" || assignment.status === "due_soon",
  );
  return [
    `DEMANDA: ${params.snapshot.actionTitle}`,
    params.actionDueLabel ? `PRAZO DA DEMANDA: ${params.actionDueLabel}` : "",
    "",
    "ITENS QUE PRECISAM DE ATENÇÃO:",
    describePendingForPrompt(attention, params.people),
  ]
    .filter((line) => line !== "")
    .join("\n");
}

function buildClientPrompt(params: {
  snapshot: ChecklistSnapshot;
  summary: ChecklistSummary;
  actionDueLabel: string | null;
}): string {
  const doneTitles = params.snapshot.items
    .filter((item) => item.isDone)
    .map((item) => `- ${item.title}`);
  const openTitles = params.snapshot.items
    .filter((item) => !item.isDone)
    .map((item) => `- ${item.title}`);
  return [
    `DEMANDA: ${params.snapshot.actionTitle}`,
    params.actionDueLabel
      ? `PREVISÃO DE ENTREGA: ${params.actionDueLabel}`
      : "SEM DATA DE ENTREGA DEFINIDA",
    `PROGRESSO: ${params.summary.done} de ${params.summary.total} etapas`,
    "",
    "CONCLUÍDAS:",
    doneTitles.join("\n") || "(nenhuma)",
    "",
    "EM PRODUÇÃO:",
    openTitles.join("\n") || "(nenhuma)",
  ].join("\n");
}

export interface NudgeTextResult {
  text: string | null;
  source: "ai" | "fallback" | "none";
}

export async function writeNudgeText(params: {
  organizationId: string;
  audience: ChecklistAudience;
  useAi: boolean;
  snapshot: ChecklistSnapshot;
  summary: ChecklistSummary;
  pending: PendingAssignment[];
  people: MentionablePerson[];
  actionDueLabel: string | null;
}): Promise<NudgeTextResult> {
  const fallback = buildFallbackNudge(params);
  if (fallback === null) return { text: null, source: "none" };
  if (!params.useAi) return { text: fallback, source: "fallback" };

  const isClient = params.audience === "CLIENT";
  try {
    const resolvedAi = await resolveAiFor({
      resourceId: AI_RESOURCE_ID,
      organizationId: params.organizationId,
      provider: "openai",
      modelId: AI_MODEL_ID,
    });
    const result = await generateText({
      model: resolvedAi.model,
      system: isClient ? CLIENT_SYSTEM_PROMPT : TEAM_SYSTEM_PROMPT,
      prompt: isClient ? buildClientPrompt(params) : buildTeamPrompt(params),
      maxRetries: 1,
      temperature: 0.5,
      maxOutputTokens: MAX_OUTPUT_TOKENS,
    });
    void recordAiUsage({
      resourceId: AI_RESOURCE_ID,
      organizationId: params.organizationId,
      provider: resolvedAi.provider,
      modelId: resolvedAi.modelId,
      keySource: resolvedAi.keySource,
      usage: result.totalUsage,
    }).catch((error) => console.warn("[checklist-broadcast] registro de uso da IA falhou", error));

    const generated = result.text.trim();
    if (!generated) return { text: fallback, source: "fallback" };

    await chargeStarsByAction(
      params.organizationId,
      AGENT_STARS_ACTIONS.AI_TEXT,
      {
        description: `Cobrança do checklist — ${params.snapshot.actionTitle}`,
        appSlug: "checklist_broadcast",
      },
    ).catch((error) =>
      console.warn("[checklist-broadcast] cobrança da IA falhou", error),
    );

    return { text: generated, source: "ai" };
  } catch (error) {
    console.warn(
      "[checklist-broadcast] IA indisponível, usando texto de reserva",
      error,
    );
    return { text: fallback, source: "fallback" };
  }
}
