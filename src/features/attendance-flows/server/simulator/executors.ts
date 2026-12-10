import "server-only";
import dayjs from "dayjs";
import type { ModelMessage } from "ai";
import { runSimulatedAiFlowBlockTurn } from "@/features/tracking-chat-ai/lib/flow-block-agent-simulation";
import type { NodeExecutionResult, NodeExecutor } from "@/features/workflows/lib/run-workflow";
import { interpolate, type WorkflowContext } from "@/features/workflows/lib/workflow-context";
import { RESUME_BY_BUTTON_REPLY } from "@/features/workflows/lib/button-reply-flow";
import { HANDOFF_MODE } from "@/features/workflows/lib/flow-links";
import { HTTP_REQUEST_OUTPUTS, parseHttpRequest } from "@/features/workflows/lib/http-request";
import { parseNotifyRecipients, parseNotifyTeamOptions } from "@/features/workflows/lib/notify-team-recipients";
import { applyVariables, firstNameOf } from "@/features/tracking-executions/lib/interpolate-message";
import { blockOutputs } from "../../lib/block-catalog";
import { LINK_BUTTON_TYPE, parseMessageHeader } from "../../lib/interactive-message";
import {
  AI_AGENT_OUTPUTS,
  ASK_QUESTION_OUTPUTS,
  DISTRIBUTE_OUTPUTS,
  ENGINE_VARIABLE,
  parseAiAgent,
  parseAskQuestion,
  parseColumnMove,
  resolveReplyDeadline,
  validateAnswer,
} from "../../lib/nodes";
import {
  SIMULATED_OUTPUT_PREFIX,
  simulatedLeadOf,
  type SimulatedButton,
  type SimulatedLead,
  type SimulationEvent,
} from "../../lib/simulation";
import { EXPIRED_RESULT, finishWith, randomizerExecutor, readClientReply, waitForReply, waitingStateOf } from "../executors";

// Executores do simulador do editor (spec 0178): mesma lógica de saída e espera dos executores reais, mas o envio vira
// evento para o celular da tela e o que mexeria fora da conversa vira aviso. Nada aqui grava no banco nem chama rede.

export interface SimulationNames {
  tags: Map<string, string>;
  statuses: Map<string, string>;
}

type Fields = Record<string, unknown>;

function asFields(value: unknown): Fields {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Fields) : {};
}

function asText(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function leadOf(context: WorkflowContext): SimulatedLead {
  const lead = simulatedLeadOf(context.lead);
  if (!lead) throw new Error("Simulação sem cliente fictício");
  return lead;
}

/** As mesmas variáveis do Enviar mensagem, com os dados do cliente fictício. */
function fillerOf(context: WorkflowContext): (text: string) => string {
  const lead = leadOf(context);
  const leadVariables: Record<string, string> = {
    "{{name}}": lead.name,
    "{{nome}}": lead.name,
    "{{primeiro_nome}}": firstNameOf(lead.name),
    "{{email}}": lead.email,
    "{{phone}}": lead.phone,
    "{{contato}}": lead.phone,
    "{{data}}": dayjs().format("DD/MM/YYYY"),
    "{{data-t}}": dayjs().format("DD/MM/YYYY HH:mm"),
    "{{track}}": lead.trackingName,
    "{{status}}": lead.statusName,
    "{{responsavel}}": lead.responsibleName,
    "{{lead_id}}": lead.id,
  };
  return (text) => interpolate(context, applyVariables(text, leadVariables));
}

function withEvents(result: NodeExecutionResult, events: SimulationEvent[]): NodeExecutionResult {
  return { ...result, output: { ...asFields(result.output), simulationEvents: events } };
}

function notice(nodeId: string, text: string, extra: Partial<NodeExecutionResult> = {}): NodeExecutionResult {
  return withEvents({ output: {}, ...extra }, [{ kind: "notice", nodeId, text }]);
}

function errorResult(nodeId: string, text: string): NodeExecutionResult {
  return withEvents({ output: { error: text }, status: "FAILED", errorMessage: text }, [{ kind: "error", nodeId, text }]);
}

/** Bloco que a simulação não roda de verdade: a pessoa escolhe a saída (RF-9). */
function chooseOutput(params: { nodeId: string; nodeType: string; data: unknown; context: WorkflowContext; text: string; ignore?: string[] }): NodeExecutionResult {
  const { nodeId, nodeType, data, context, text, ignore = [] } = params;
  if (waitingStateOf(nodeId, context)) {
    const reply = readClientReply(context);
    if (reply.hasTimedOut) return finishWith("no_reply");
    if (reply.clickedId.startsWith(SIMULATED_OUTPUT_PREFIX)) {
      const output = reply.clickedId.slice(SIMULATED_OUTPUT_PREFIX.length);
      return finishWith(output === "source-1" ? "main" : output);
    }
  }
  const options: SimulatedButton[] = blockOutputs(nodeType, data)
    .filter((output) => !ignore.includes(output.handleId))
    .map((output) => ({ id: `${SIMULATED_OUTPUT_PREFIX}${output.handleId}`, text: output.label }));
  return withEvents(waitForReply({ choosing: true }, resolveReplyDeadline(asFields(data).replyTimeoutMinutes).timeoutMinutes), [
    { kind: "choice", nodeId, text, options },
  ]);
}

// ─── Enviar mensagem ─────────────────────────────────────────

const MEDIA_FIELDS = [
  ["IMAGE", "image", "imageUrl"],
  ["VIDEO", "video", "videoUrl"],
  ["AUDIO", "audio", "audioUrl"],
  ["DOCUMENT", "document", "documentUrl"],
] as const;

type MessageEvent = Extract<SimulationEvent, { kind: "message" }>;

function headerTextOf(value: unknown, fillText: (text: string) => string): Pick<MessageEvent, "header" | "media"> {
  const header = parseMessageHeader(value);
  if (!header) return {};
  if (header.type === "text") return { header: fillText(header.text ?? "").trim() };
  return { media: header.mediaUrl ? { type: header.type, url: header.mediaUrl, fileName: header.fileName } : undefined };
}

const sendMessage: NodeExecutor = async ({ nodeId, data, context }) => {
  const action = asFields(data.action);
  const payload = asFields(action.payload);
  const fillText = fillerOf(context);
  const payloadType = asText(payload.type) || "TEXT";

  if (asFields(action.target).sendMode === "CUSTOM") {
    return notice(nodeId, "Mandaria esta mensagem para outro número, não para o cliente.");
  }

  const media = MEDIA_FIELDS.find(([type]) => type === payloadType);
  if (media) {
    const [, kind, urlField] = media;
    const url = asText(payload[urlField]);
    if (!url) return errorResult(nodeId, "Mensagem sem o arquivo escolhido");
    return withEvents({ output: { sent: true, simulated: true } }, [
      { kind: "message", nodeId, text: fillText(asText(payload.caption)).trim(), media: { type: kind, url, fileName: asText(payload.fileName) || undefined } },
    ]);
  }

  if (payloadType === "TEMPLATE") {
    return withEvents({ output: { sent: true, simulated: true } }, [
      { kind: "message", nodeId, text: `📄 Template "${asText(payload.templateName) || "sem nome"}"` },
      { kind: "notice", nodeId, text: "No WhatsApp sai o texto aprovado do template, com as variáveis preenchidas." },
    ]);
  }

  if (payloadType === "CONSENT" || payloadType === "FORM_CHAT") {
    return notice(nodeId, "Este passo de conversa não roda no teste; o fluxo segue.");
  }

  if (payloadType === LINK_BUTTON_TYPE) {
    const bodyText = fillText(asText(payload.message)).trim();
    if (!bodyText) return errorResult(nodeId, "Texto da mensagem vazio");
    return withEvents({ output: { sent: true, simulated: true } }, [
      {
        kind: "message",
        nodeId,
        text: bodyText,
        ...headerTextOf(payload.header, fillText),
        footer: fillText(asText(payload.footerText)).trim() || undefined,
        link: { text: asText(payload.ctaText) || "Abrir", url: fillText(asText(payload.ctaUrl)) },
      },
    ]);
  }

  if (payloadType === "BUTTONS") {
    if (payload.mode === "preset") return notice(nodeId, "Menu salvo não aparece no teste; o fluxo segue.");
    const buttons: SimulatedButton[] = (Array.isArray(payload.buttons) ? payload.buttons : [])
      .map((button) => asFields(button))
      .filter((button) => asText(button.id) && asText(button.text))
      .map((button) => ({ id: asText(button.id), text: asText(button.text), description: asText(button.description) || undefined }));
    const bodyText = fillText(asText(payload.bodyText) || asText(payload.message)).trim();
    if (!bodyText) return errorResult(nodeId, "Texto principal do menu vazio");
    if (buttons.length === 0) return errorResult(nodeId, "Menu sem botões");
    const event: SimulationEvent = {
      kind: "message",
      nodeId,
      text: bodyText,
      ...headerTextOf(payload.header, fillText),
      footer: fillText(asText(payload.footerText)).trim() || undefined,
      buttons,
      menuFormat: payload.menuFormat === "LIST" ? "LIST" : "BUTTON",
      listButton: asText(payload.listButton) || undefined,
    };
    // Mesmo retorno do executor real: o motor volta ao bloco só para escolher a saída do toque.
    if (payload.waitForReply === true) {
      return withEvents(
        {
          status: "WAITING",
          output: {
            sent: true,
            simulated: true,
            eventNames: ["message-incoming"],
            timeoutMinutes: resolveReplyDeadline(payload.replyTimeoutMinutes).timeoutMinutes,
            resumeOutputFrom: RESUME_BY_BUTTON_REPLY,
            buttonIds: buttons.map((button) => button.id),
          },
        },
        [event],
      );
    }
    return withEvents({ output: { sent: true, simulated: true } }, [event]);
  }

  const text = fillText(asText(payload.message) || asText(payload.text)).trim();
  if (!text) return errorResult(nodeId, "Mensagem vazia depois de preencher as variáveis");
  return withEvents({ output: { sent: true, simulated: true } }, [{ kind: "message", nodeId, text }]);
};

// ─── Pergunta ────────────────────────────────────────────────

const askQuestion: NodeExecutor = async ({ nodeId, data, context }) => {
  const config = parseAskQuestion(data);
  if (!config.question) return errorResult(nodeId, "Pergunta sem texto");
  const fillText = fillerOf(context);
  const waiting = waitingStateOf<{ attempts: number }>(nodeId, context);
  if (!waiting) {
    return withEvents(waitForReply({ attempts: 0 }, config.replyDeadline.timeoutMinutes), [
      { kind: "message", nodeId, text: fillText(config.question) },
    ]);
  }

  const reply = readClientReply(context);
  if (reply.hasTimedOut) return config.replyDeadline.hasDeadline ? finishWith(ASK_QUESTION_OUTPUTS.noReply) : EXPIRED_RESULT;
  const lastEvent = asFields(asFields(context.vars).lastEvent);
  const value = config.answerType === "FILE" ? (asText(lastEvent.mediaType) ? `foto-simulada-${Date.now()}` : null) : validateAnswer(config.answerType, reply.text);
  if (value === null) {
    const attempts = waiting.attempts + 1;
    if (attempts >= config.maxAttempts) return finishWith(ASK_QUESTION_OUTPUTS.invalid, { attempts });
    return withEvents(waitForReply({ attempts }, config.replyDeadline.timeoutMinutes), [
      { kind: "message", nodeId, text: fillText(config.invalidMessage) },
    ]);
  }
  const saveToField = config.answerType === "FILE" ? null : config.saveToField;
  const variableName = config.variableName || saveToField;
  return {
    chosenOutput: ASK_QUESTION_OUTPUTS.answered,
    output: {
      isWaitingReply: false,
      finishedBy: ASK_QUESTION_OUTPUTS.answered,
      ...(variableName ? { vars: { [variableName]: value } } : {}),
      ...(saveToField ? { lead: { [saveToField]: value } } : {}),
    },
  };
};

// ─── O que mexeria fora da conversa (RF-8) ───────────────────

function tagExecutor(names: SimulationNames): NodeExecutor {
  return async ({ nodeId, data, context }) => {
    const action = asFields(data.action);
    const tagIds = (Array.isArray(action.tagsIds) ? action.tagsIds : []).map(String);
    if (tagIds.length === 0) return errorResult(nodeId, "Nenhuma etiqueta escolhida");
    const isRemoving = action.type === "REMOVE";
    const current = new Set(leadOf(context).tagIds);
    // Igual à produção: etiqueta arquivada ou de outra empresa não é aplicada.
    const activeTagIds = tagIds.filter((tagId) => names.tags.has(tagId));
    if (activeTagIds.length === 0) return notice(nodeId, "As etiquetas deste bloco estão arquivadas: nada mudaria.");
    for (const tagId of activeTagIds) {
      if (isRemoving) current.delete(tagId);
      else current.add(tagId);
    }
    const tagNames = activeTagIds.map((tagId) => names.tags.get(tagId)).join(", ");
    return notice(nodeId, `${isRemoving ? "Tiraria" : "Adicionaria"} a etiqueta: ${tagNames}`, { output: { lead: { tagIds: [...current] } } });
  };
}

function finishExecutor(names: SimulationNames): NodeExecutor {
  return async ({ nodeId, data, context }) => {
    const { endFlow, columns } = parseColumnMove(data);
    const lead = leadOf(context);
    const statusId = columns[lead.trackingId];
    const statusName = statusId ? names.statuses.get(statusId) : undefined;
    const lines = [statusName ? `Moveria o lead para a coluna ${statusName}` : "", endFlow ? "Fluxo encerrado" : ""].filter(Boolean);
    if (lines.length === 0) return { output: { endFlow } };
    return notice(nodeId, lines.join(" · "), { output: { endFlow, ...(statusName ? { lead: { statusId, statusName } } : {}) } });
  };
}

const distribute: NodeExecutor = async ({ nodeId, context }) => {
  const lead = leadOf(context);
  if (waitingStateOf(nodeId, context)) {
    const reply = readClientReply(context);
    // Sem escolha até o prazo: a pessoa não decidiu, então ninguém foi achado.
    if (reply.hasTimedOut || reply.clickedId === `${SIMULATED_OUTPUT_PREFIX}${DISTRIBUTE_OUTPUTS.noAttendant}`) return finishWith(DISTRIBUTE_OUTPUTS.noAttendant);
    if (reply.clickedId === `${SIMULATED_OUTPUT_PREFIX}${DISTRIBUTE_OUTPUTS.assigned}`) {
      return {
        chosenOutput: DISTRIBUTE_OUTPUTS.assigned,
        output: { isWaitingReply: false, vars: { atendente: "Atendente (teste)" }, lead: { responsibleId: "simulacao", responsibleName: "Atendente (teste)" } },
      };
    }
  }
  return withEvents(waitForReply({ choosing: true }, 60), [
    {
      kind: "choice",
      nodeId,
      text: `Distribuição: escolheria o próximo atendente do rodízio de ${lead.trackingName}.`,
      options: [
        { id: `${SIMULATED_OUTPUT_PREFIX}main`, text: "Achou atendente" },
        { id: `${SIMULATED_OUTPUT_PREFIX}${DISTRIBUTE_OUTPUTS.noAttendant}`, text: "Ninguém disponível" },
      ],
    },
  ]);
};

const notifyTeam: NodeExecutor = async ({ nodeId, data, context }) => {
  const recipients = parseNotifyRecipients(data);
  const options = parseNotifyTeamOptions(data);
  const who = recipients
    ? [
        ...(recipients.responsible ? ["o responsável"] : []),
        ...(recipients.userIds.length ? [`${recipients.userIds.length} membro(s)`] : []),
        ...(recipients.phones.length ? [`${recipients.phones.length} número(s)`] : []),
      ].join(", ")
    : "";
  return notice(nodeId, `Avisaria ${who || "a equipe"}: "${fillerOf(context)(options.message).slice(0, 300)}"`);
};

const httpRequest: NodeExecutor = async ({ nodeId, data, context }) => {
  const config = parseHttpRequest(data);
  // Igual à produção: sem URL, o bloco sai por "Falhou" em vez de parar o fluxo.
  if (!config.endpoint) return notice(nodeId, "Requisição HTTP sem URL. Segue por \"Falhou\".", { chosenOutput: HTTP_REQUEST_OUTPUTS.failed, output: { error: "endpoint_missing" } });
  const url = config.endpoint.replace(/\{\{[^{}]+\}\}/g, (placeholder) => fillerOf(context)(placeholder));
  return notice(nodeId, `Chamaria ${config.method} ${url} (no teste não envia). Segue por "Deu certo".`, {
    output: { vars: { [config.variableName]: { ok: true, status: 200, data: null, simulated: true } } },
  });
};

const callWorkflow: NodeExecutor = async ({ nodeId, data }) => {
  const name = asText(data.workflowName);
  if (data.mode === HANDOFF_MODE) return notice(nodeId, `Acionaria a automação ${name ? `"${name}"` : "escolhida"} e seguiria.`);
  return notice(nodeId, `Seguiria no fluxo ${name ? `"${name}"` : "escolhido"}. O teste para aqui.`, { output: { endFlow: true } });
};

function historyOf(lead: SimulatedLead): ModelMessage[] {
  const messages: ModelMessage[] = (lead.transcript ?? []).map((entry) =>
    entry.from === "client" ? { role: "user", content: entry.text } : { role: "assistant", content: entry.text },
  );
  // O modelo espera a conversa começando pelo cliente.
  const firstClientIndex = messages.findIndex((message) => message.role === "user");
  return firstClientIndex < 0 ? [] : messages.slice(firstClientIndex);
}

/** A IA de verdade, com as instruções e saídas do bloco; só não envia nem grava no lead (RF-9). */
function aiAgentExecutor(organizationId: string): NodeExecutor {
  return async ({ nodeId, data, context }) => {
    const config = parseAiAgent(data);
    const lead = leadOf(context);
    const waiting = waitingStateOf<{ replies: number }>(nodeId, context);
    const replies = waiting?.replies ?? 0;
    if (waiting) {
      const reply = readClientReply(context);
      if (reply.hasTimedOut) return config.replyDeadline.hasDeadline ? finishWith(AI_AGENT_OUTPUTS.noReply) : EXPIRED_RESULT;
      if (replies >= config.maxReplies) return finishWith(AI_AGENT_OUTPUTS.maxReplies);
    }
    const fillText = fillerOf(context);
    const turn = await runSimulatedAiFlowBlockTurn({
      organizationId,
      trackingId: lead.trackingId,
      leadName: lead.name,
      block: {
        ...config,
        instructions: fillText(config.instructions),
        goal: fillText(config.goal),
        assistant: config.assistant ? { ...config.assistant, prompt: fillText(config.assistant.prompt) } : null,
      },
      knownValues: readableFlowVariables(context),
      history: historyOf(lead),
    });
    if (turn.kind === "error") {
      return withEvents(finishWith(AI_AGENT_OUTPUTS.error), [{ kind: "error", nodeId, text: `Agente de IA: ${turn.reason}` }]);
    }
    const events: SimulationEvent[] = turn.parts.map((text) => ({ kind: "message", nodeId, text }));
    for (const [name, value] of Object.entries(turn.capturedValues)) events.push({ kind: "notice", nodeId, text: `IA guardou ${name}: ${value}` });
    const vars = turn.capturedValues;
    if (turn.exitOutput) {
      const label = blockOutputs("AI_AGENT", data).find((output) => output.handleId === turn.exitOutput)?.label ?? turn.exitOutput;
      events.push({ kind: "notice", nodeId, text: `IA encerrou a etapa: ${label}` });
      return withEvents({ chosenOutput: turn.exitOutput, output: { vars } }, events);
    }
    return withEvents(
      {
        status: "WAITING",
        output: {
          isWaitingReply: true,
          resumeSameNode: true,
          state: { replies: replies + 1 },
          eventNames: ["message-incoming"],
          timeoutMinutes: config.replyDeadline.timeoutMinutes,
          vars,
        },
      },
      events,
    );
  };
}

function readableFlowVariables(context: WorkflowContext): Record<string, string> {
  return Object.fromEntries(
    Object.entries(context.vars ?? {}).flatMap(([name, value]) => (typeof value === "string" && !ENGINE_VARIABLE.test(name) ? [[name, value]] : [])),
  );
}

function promoExecutor(label: string): NodeExecutor {
  return async ({ nodeId, nodeType, data, context }) =>
    chooseOutput({ nodeId, nodeType, data, context, ignore: ["no_reply"], text: `🎟️ ${label}: no teste não consulta a promoção. Escolha o resultado.` });
}

export function buildSimulationExecutors(names: SimulationNames, organizationId: string): Map<string, NodeExecutor> {
  return new Map<string, NodeExecutor>([
    ["SEND_MESSAGE", sendMessage],
    ["ASK_QUESTION", askQuestion],
    ["RANDOMIZER", randomizerExecutor],
    ["DISTRIBUTE", distribute],
    ["FINISH_ATTENDANCE", finishExecutor(names)],
    ["AI_AGENT", aiAgentExecutor(organizationId)],
    ["TAG", tagExecutor(names)],
    ["NOTIFY_TEAM", notifyTeam],
    ["HTTP_REQUEST", httpRequest],
    ["CALL_WORKFLOW", callWorkflow],
    ["PROMO_ENROLL", promoExecutor("Inscrição na promoção")],
    ["PROMO_RECEIPT", promoExecutor("Registro do cupom")],
    ["PROMO_LOOKUP", promoExecutor("Consulta da promoção")],
  ]);
}
