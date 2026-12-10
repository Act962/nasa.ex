import "server-only";
import dayjs from "dayjs";
import prisma from "@/lib/prisma";
import type { ModelMessage } from "ai";
import { runSimulatedAiFlowBlockTurn } from "@/features/tracking-chat-ai/lib/flow-block-agent-simulation";
import type { NodeExecutionResult, NodeExecutor } from "@/features/workflows/lib/run-workflow";
import { interpolate, type WorkflowContext } from "@/features/workflows/lib/workflow-context";
import { RESUME_BY_BUTTON_REPLY } from "@/features/workflows/lib/button-reply-flow";
import { HANDOFF_MODE } from "@/features/workflows/lib/flow-links";
import { HTTP_REQUEST_OUTPUTS, parseHttpRequest } from "@/features/workflows/lib/http-request";
import { CONSENT_TYPE, FORM_CHAT_TYPE, stepReplyId } from "@/features/workflows/lib/conversation-steps";
import { runConsentStepWith, runFormChatStepWith, type ConversationStepPort } from "@/features/workflows/lib/agent-executors/conversation-steps";
import { parseNotifyRecipients, parseNotifyTeamOptions } from "@/features/workflows/lib/notify-team-recipients";
import { applyVariables, firstNameOf } from "@/features/tracking-executions/lib/interpolate-message";
import { toWorkflowTemplateContent } from "@/features/tracking-executions/lib/send-template-to-lead";
import { renderTemplateText } from "@/features/campanhas/lib/template-variables";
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

/** Passos de conversa no teste: pergunta vira mensagem no celular e nada é gravado (as respostas ficam no estado do passo). */
function simulatedStepPort(params: { nodeId: string; organizationId: string; lead: SimulatedLead; events: SimulationEvent[] }): ConversationStepPort {
  const { nodeId, organizationId, lead, events } = params;
  const say = async (text: string) => {
    events.push({ kind: "message", nodeId, text });
  };
  return {
    say,
    ask: async (question) => {
      const options = question.options ?? [];
      if (options.length === 0) return say(question.text);
      events.push({
        kind: "message",
        nodeId,
        text: question.text,
        buttons: options.map((option) => ({ id: stepReplyId(nodeId, option.key), text: option.title })),
        menuFormat: options.length > 3 ? "LIST" : "BUTTON",
        listButton: "Ver opções",
      });
    },
    hasAcceptedBefore: async () => false,
    recordConsent: async ({ hasAccepted, hasTimedOut }) => {
      const text = hasAccepted ? 'Registraria o aceite no histórico do lead e a etiqueta "Aceitou os termos".' : hasTimedOut ? "Sem resposta: registraria como recusa." : "Registraria a recusa no histórico do lead.";
      events.push({ kind: "notice", nodeId, text });
    },
    loadForm: async (formId) => {
      const form = formId ? await prisma.form.findFirst({ where: { id: formId, organizationId }, select: { id: true, name: true, organizationId: true, jsonBlock: true } }) : null;
      if (!form) return null;
      return { form, lead: { id: lead.id, name: lead.name, email: lead.email || null, phone: lead.phone, document: null, deliveryAddress: null } };
    },
    readDraft: async (state) => ({ ...(state.simulatedAnswers ?? {}) }),
    saveDraft: async ({ answers }) => ({ simulatedAnswers: { ...answers } }),
    completeForm: async ({ loaded }) => {
      events.push({ kind: "notice", nodeId, text: `Gravaria a ficha do formulário "${loaded.form.name}" ligada ao lead.` });
    },
  };
}
/** Menu salvo na aba Botões do funil: igual à produção, sai sem esperar o toque. */
async function presetMenu(nodeId: string, presetId: string, organizationId: string, fillText: (text: string) => string): Promise<NodeExecutionResult> {
  const preset = presetId
    ? await prisma.aiButtonPreset.findFirst({
        where: { id: presetId, isActive: true, tracking: { organizationId } },
        select: { bodyText: true, footerText: true, buttons: true, menuFormat: true, listButton: true },
      })
    : null;
  if (!preset) return errorResult(nodeId, "Menu salvo não encontrado ou desativado");
  const buttons: SimulatedButton[] = (Array.isArray(preset.buttons) ? preset.buttons : [])
    .map((button) => asFields(button))
    .filter((button) => asText(button.id) && asText(button.text))
    .map((button) => ({ id: asText(button.id), text: asText(button.text) }));
  const bodyText = fillText(preset.bodyText).trim();
  if (!bodyText) return errorResult(nodeId, "Texto principal do menu vazio");
  if (buttons.length === 0) return errorResult(nodeId, "Menu sem botões válidos");
  return withEvents({ output: { sent: true, simulated: true } }, [
    {
      kind: "message",
      nodeId,
      text: bodyText,
      footer: preset.footerText ? fillText(preset.footerText).trim() || undefined : undefined,
      buttons,
      menuFormat: preset.menuFormat === "LIST" ? "LIST" : "BUTTON",
      listButton: preset.listButton ?? undefined,
    },
  ]);
}

const sendMessageExecutor = (organizationId: string): NodeExecutor => async ({ nodeId, data, context }) => {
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
    const template = toWorkflowTemplateContent(payload, fillText);
    if (!template) return errorResult(nodeId, "Selecione um template aprovado");
    const body = renderTemplateText(template.bodyText, template.bodyParameters).trim();
    return withEvents({ output: { sent: true, simulated: true } }, [
      {
        kind: "message",
        nodeId,
        text: body || `📄 Template "${template.templateName}"`,
        header: template.headerText ? renderTemplateText(template.headerText, template.headerParameters).trim() || undefined : undefined,
      },
    ]);
  }

  if (payloadType === CONSENT_TYPE || payloadType === FORM_CHAT_TYPE) {
    // A mesma lógica da produção (spec 0099), com o envio e a gravação trocados pelo celular da tela.
    const events: SimulationEvent[] = [];
    const run = { nodeId, payload, context, dryRun: false };
    const port = simulatedStepPort({ nodeId, organizationId, lead: leadOf(context), events });
    const result = payloadType === CONSENT_TYPE ? await runConsentStepWith(run, port) : await runFormChatStepWith(run, port);
    return withEvents(result, events);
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
    if (payload.mode === "preset") return presetMenu(nodeId, asText(payload.presetId), organizationId, fillText);    const buttons: SimulatedButton[] = (Array.isArray(payload.buttons) ? payload.buttons : [])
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

/** Saída do bloco que leva o teste ao outro fluxo: o executor do teste continua nele (spec 0139, CB-8). */
export const SIMULATED_HANDOFF_KEY = "simulatedHandoffTo";

function callWorkflowExecutor(organizationId: string): NodeExecutor {
  return async ({ nodeId, data }) => {
    const name = asText(data.workflowName);
    if (data.mode === HANDOFF_MODE) return notice(nodeId, `Acionaria a automação ${name ? `"${name}"` : "escolhida"} e seguiria.`);
    const workflowId = asText(data.workflowId);
    const target = workflowId
      ? await prisma.workflow.findFirst({
          where: { id: workflowId, organizationId },
          select: { id: true, name: true, kind: true, isActive: true, nodes: { where: { type: "ATTENDANCE_START" }, select: { id: true }, take: 1 } },
        })
      : null;
    // Mesmas recusas da produção (control.ts): o teste avisa o que impediria o cliente de seguir.
    if (!target) return errorResult(nodeId, "O fluxo conectado não foi encontrado nesta empresa.");
    if (target.kind !== "ATTENDANCE") return notice(nodeId, `Rodaria a automação "${target.name}" e seguiria.`);
    if (!target.isActive) return errorResult(nodeId, `O fluxo conectado "${target.name}" está desligado. Ligue-o para o cliente seguir nele.`);
    if (target.nodes.length === 0) return errorResult(nodeId, `O fluxo conectado "${target.name}" não tem bloco de Início.`);
    return notice(nodeId, `Segue no fluxo "${target.name}".`, { output: { endFlow: true, [SIMULATED_HANDOFF_KEY]: target.id } });
  };
}

function historyOf(lead: SimulatedLead): ModelMessage[] {
  const messages: ModelMessage[] = (lead.transcript ?? []).map((entry) =>
    entry.from === "client" ? { role: "user", content: entry.text } : { role: "assistant", content: entry.text },
  );
  // O modelo espera a conversa começando pelo cliente.
  const firstClientIndex = messages.findIndex((message) => message.role === "user");
  return firstClientIndex < 0 ? [] : messages.slice(firstClientIndex);
}

/** A IA de verdade, com as instruções e saídas do bloco; só não envia nem grava no lead (RF-9). */
function aiAgentExecutor(organizationId: string, names: SimulationNames): NodeExecutor {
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
      lead: { name: lead.name, phone: lead.phone, email: lead.email, tags: lead.tagIds.flatMap((tagId) => (names.tags.has(tagId) ? [{ id: tagId, name: names.tags.get(tagId) ?? "" }] : [])) },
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
    // O que a IA fez com as ferramentas vem antes do texto, na ordem em que aconteceu.
    const events: SimulationEvent[] = turn.actions.map((action): SimulationEvent =>
      action.kind === "menu"
        ? { kind: "message", nodeId, text: action.text, footer: action.footer, buttons: action.buttons, menuFormat: action.menuFormat, listButton: action.listButton }
        : { kind: "notice", nodeId, text: action.text },
    );
    events.push(...turn.parts.map((text): SimulationEvent => ({ kind: "message", nodeId, text })));
    for (const [name, value] of Object.entries(turn.capturedValues)) events.push({ kind: "notice", nodeId, text: `IA guardou ${name}: ${value}` });
    const vars = turn.capturedValues;
    // Etiqueta que a IA aplicou vale para as Condições seguintes, como no lead real.
    const leadPatch = turn.appliedTagIds.length > 0 ? { lead: { tagIds: [...new Set([...lead.tagIds, ...turn.appliedTagIds])] } } : {};
    if (turn.exitOutput) {
      const label = blockOutputs("AI_AGENT", data).find((output) => output.handleId === turn.exitOutput)?.label ?? turn.exitOutput;
      events.push({ kind: "notice", nodeId, text: `IA encerrou a etapa: ${label}` });
      return withEvents({ chosenOutput: turn.exitOutput, output: { vars, ...leadPatch } }, events);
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
          ...leadPatch,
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
    ["SEND_MESSAGE", sendMessageExecutor(organizationId)],
    ["ASK_QUESTION", askQuestion],
    ["RANDOMIZER", randomizerExecutor],
    ["DISTRIBUTE", distribute],
    ["FINISH_ATTENDANCE", finishExecutor(names)],
    ["AI_AGENT", aiAgentExecutor(organizationId, names)],
    ["TAG", tagExecutor(names)],
    ["NOTIFY_TEAM", notifyTeam],
    ["HTTP_REQUEST", httpRequest],
    ["CALL_WORKFLOW", callWorkflowExecutor(organizationId)],
    ["PROMO_ENROLL", promoExecutor("Inscrição na promoção")],
    ["PROMO_RECEIPT", promoExecutor("Registro do cupom")],
    ["PROMO_LOOKUP", promoExecutor("Consulta da promoção")],
  ]);
}
