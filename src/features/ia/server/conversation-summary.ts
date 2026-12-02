import "server-only";
import dayjs from "dayjs";
import { generateText } from "ai";
import prisma from "@/lib/prisma";
import { buildBrandedContext, prependBrandToTextSystem } from "@/features/nasa-planner/lib/brand-context";
import { chargeStarsByAction } from "@/features/stars/lib/charge-by-action";
import { recordAiUsage } from "./record-ai-usage";
import { resolveAiFor } from "./resolve-ai-for";

// Resumo da conversa por IA: o botão do chat e o bloco "Avisar a equipe" do FlowAstro (spec 0156, D-4) usam o mesmo
// prompt e a mesma cobrança (2★ por resumo).

export const CONVERSATION_SUMMARY_MESSAGE_LIMIT = 20;

const SUMMARY_SYSTEM = `
Você é um assistente especializado em análise de conversas de atendimento ao cliente.

Seu trabalho é analisar uma conversa entre um CLIENTE e um ATENDENTE e gerar um resumo claro e objetivo.

Regras importantes:
- Responda sempre em português.
- Não invente informações que não estejam na conversa.
- Ignore mensagens curtas sem significado relevante como "ok", "👍", "obrigado".
- Seja direto e objetivo.
- Não escreva frases de encerramento.
- Não explique o que você fez.

Considere:
- CLIENTE: mensagens enviadas pelo cliente
- ATENDENTE: mensagens enviadas pela empresa/sistema

Estrutura obrigatória da resposta:

Resumo da Conversa:
Explique em 2 a 4 frases o contexto geral da conversa.

Motivo do Contato:
Explique qual foi o problema, dúvida ou solicitação do cliente.

Principais Informações:
Liste em tópicos as informações importantes mencionadas.

Status da Conversa:
Explique se o problema foi resolvido, está pendente ou não ficou claro.

Próximas Ações (se houver):
Liste possíveis ações necessárias.
`;

/** Versão curta para caber num aviso de WhatsApp. */
const SHORT_SUMMARY_SYSTEM = `
Você resume conversas de atendimento para a equipe que vai assumir o cliente.

Regras:
- Responda em português, em no máximo 5 linhas curtas.
- Diga o que o cliente quer e as informações importantes que ele deu.
- Não invente nada que não esteja na conversa.
- Ignore mensagens sem conteúdo, como "ok" e "obrigado".
- Não escreva introdução nem encerramento.
`;

export type ConversationSummaryStyle = "full" | "short";

interface TranscriptMessage {
  body: string | null;
  mediaCaption: string | null;
  mediaType: string | null;
  fromMe: boolean;
  senderName: string | null;
  createdAt: Date;
}

export function buildConversationTranscript(messages: TranscriptMessage[]): string {
  return messages
    .map((message) => {
      const role = message.fromMe ? "ATENDENTE" : "CLIENTE";
      const senderName = message.senderName || (message.fromMe ? "Atendente" : "Cliente");
      const content = message.body?.trim() || message.mediaCaption || (message.mediaType ? `[${message.mediaType}]` : "") || "[mensagem vazia]";
      return `[${role}] ${senderName} (${dayjs(message.createdAt).format("DD/MM/YYYY HH:mm")}): ${content}`;
    })
    .join("\n");
}

export async function buildConversationSummarySystem(organizationId: string, style: ConversationSummaryStyle = "full"): Promise<string> {
  const baseSystem = style === "short" ? SHORT_SUMMARY_SYSTEM : SUMMARY_SYSTEM;
  // Identidade da marca no prompt para o resumo "soar como a marca".
  const brandContext = await buildBrandedContext(organizationId);
  return brandContext ? prependBrandToTextSystem(baseSystem, brandContext) : baseSystem;
}

export function chargeConversationSummary(organizationId: string, userId?: string) {
  return chargeStarsByAction(organizationId, "generate_summary", {
    userId,
    appSlug: "generate_summary",
    description: "Resumo de Conversa (Gemini)",
  });
}

export type ConversationSummaryResult = { kind: "ok"; text: string } | { kind: "no_stars" } | { kind: "no_messages" } | { kind: "error"; reason: string };

/** Resumo das últimas mensagens da conversa do lead, sem streaming. Cobra só quando há mensagens para resumir. */
export async function summarizeLeadConversation(params: { organizationId: string; conversationId: string; style?: ConversationSummaryStyle }): Promise<ConversationSummaryResult> {
  try {
    const latestMessages = await prisma.message.findMany({
      where: { conversationId: params.conversationId },
      orderBy: { createdAt: "desc" },
      take: CONVERSATION_SUMMARY_MESSAGE_LIMIT,
      select: { body: true, mediaCaption: true, mediaType: true, fromMe: true, senderName: true, createdAt: true },
    });
    if (latestMessages.length === 0) return { kind: "no_messages" };

    const resolvedAi = await resolveAiFor({ resourceId: "chat.assist", organizationId: params.organizationId, provider: "google", modelId: "gemini-2.5-flash" });
    const result = await generateText({
      model: resolvedAi.model,
      system: await buildConversationSummarySystem(params.organizationId, params.style ?? "short"),
      messages: [{ role: "user", content: `Analise a conversa abaixo e gere o resumo solicitado:\n\n${buildConversationTranscript(latestMessages.reverse())}` }],
      temperature: 0.2,
      experimental_telemetry: { isEnabled: true, functionId: "summarize-lead-conversation" },
    });
    const text = result.text.trim();
    if (!text) return { kind: "error", reason: "empty_summary" };
    // Cobra só o resumo que saiu: IA fora do ar não pode custar Stars (spec 0156, CA-9).
    const charge = await chargeConversationSummary(params.organizationId);
    if (!charge.success) return { kind: "no_stars" };
    await recordAiUsage({
      resourceId: "chat.assist",
      feature: "chat.summary",
      organizationId: params.organizationId,
      provider: resolvedAi.provider,
      modelId: resolvedAi.modelId,
      keySource: resolvedAi.keySource,
      usage: result.usage,
      starsCharged: charge.cost,
    }).catch(() => undefined);
    return { kind: "ok", text };
  } catch (error) {
    return { kind: "error", reason: error instanceof Error ? error.message : String(error) };
  }
}
