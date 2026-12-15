import "server-only";
import { generateText, type LanguageModel, type ModelMessage, type ToolSet } from "ai";

// Resposta ao cliente de uma rodada da IA com ferramentas. O `result.text` do AI SDK traz só o texto da última volta;
// a resposta costuma vir junto da chamada de ferramenta (gravar um dado) e a volta seguinte sai vazia.

const WRITE_REPLY_INSTRUCTION =
  "# Agora responda o cliente\nVocê já usou as ferramentas desta rodada, mas ainda não escreveu nada para o cliente. Escreva agora a sua próxima mensagem para ele, seguindo as instruções acima. Não chame ferramentas.";

/** Texto da última volta que escreveu algo: juntar todas mandaria ao cliente a mesma pergunta reescrita duas vezes. */
export function replyTextOfSteps(steps: ReadonlyArray<{ text: string }>): string {
  for (let index = steps.length - 1; index >= 0; index--) {
    const text = steps[index].text.trim();
    if (text) return text;
  }
  return "";
}

// Mensagem da IA sem texto nem chamada de ferramenta (só raciocínio) no fim do histórico vira "prefill" e a Anthropic recusa.
function hasContent(message: ModelMessage): boolean {
  if (message.role !== "assistant") return true;
  if (typeof message.content === "string") return message.content.trim().length > 0;
  return message.content.some((part) => (part.type === "text" && part.text.trim().length > 0) || part.type === "tool-call");
}

export interface MissingReply {
  text: string;
  inputTokens: number;
  outputTokens: number;
}

/** Rodada que só usou ferramentas: uma chamada a mais, sem ferramentas, pedindo a mensagem ao cliente. */
export async function generateMissingReply(params: {
  model: LanguageModel;
  system: string;
  tools: ToolSet;
  messages: ModelMessage[];
  responseMessages: ModelMessage[];
}): Promise<MissingReply> {
  const result = await generateText({
    model: params.model,
    system: `${params.system}\n\n${WRITE_REPLY_INSTRUCTION}`,
    // As ferramentas continuam declaradas porque o histórico tem chamadas a elas; "none" impede uma nova.
    tools: params.tools,
    toolChoice: "none",
    messages: [...params.messages, ...params.responseMessages.filter(hasContent)],
  });
  return {
    text: result.text.trim(),
    inputTokens: result.totalUsage?.inputTokens ?? 0,
    outputTokens: result.totalUsage?.outputTokens ?? 0,
  };
}
