// O que cada bloco mostra no cartão do editor do FlowAstro (spec 0139): o conteúdo, não um resumo técnico.
import { ATTENDANCE_ENTRY_LABELS, parseAttendanceEntry, type FlowAudience } from "./entry-rules";
import { HANDOFF_MODE } from "@/features/workflows/lib/flow-links";
import { savedReplyVariableOf } from "@/features/workflows/lib/button-reply-flow";
import { hasInvalidTypedPhone, parseNotifyRecipients, parseNotifyTeamOptions } from "@/features/workflows/lib/notify-team-recipients";
import { LINK_BUTTON_TYPE, linkButtonUrlProblem, parseMessageHeader } from "./interactive-message";
import { findTemplateProblems } from "@/features/workflows/lib/validate-node";
import { httpRequestProblems, parseHttpRequest } from "@/features/workflows/lib/http-request";
import { ANSWER_TYPE_LABELS, parseAiAgent, parseAskQuestion, parseColumnMove, parsePromoLookup, parsePromoReceipt, parseRandomizerPaths } from "./nodes";

export interface PreviewLine {
  text: string;
  isEmpty?: boolean;
}

type Fields = Record<string, unknown>;

function asFields(value: unknown): Fields {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Fields) : {};
}

function line(text: string, emptyText: string): PreviewLine {
  return text.trim() ? { text: text.trim() } : { text: emptyText, isEmpty: true };
}

const HEADER_MEDIA_LABELS = { image: "Imagem", video: "Vídeo", document: "Documento" } as const;

/** Template do bloco (envio fixo ou reserva, spec 0144): o nome, ou o que falta. */
function templateLine(template: Fields, prefix: string, label: string): PreviewLine {
  const problem = findTemplateProblems(template, label)[0];
  return problem ? { text: problem, isEmpty: true } : { text: `${prefix}${String(template.templateName)}` };
}

function headerLines(payload: Fields): PreviewLine[] {
  const header = parseMessageHeader(payload.header);
  if (!header) return [];
  return [{ text: header.type === "text" ? (header.text ?? "") : `${HEADER_MEDIA_LABELS[header.type]} no cabeçalho` }];
}

const WAIT_UNIT_LABELS: Record<string, string> = { minutes: "minuto(s)", hours: "hora(s)", days: "dia(s)" };

function messageLines(payload: Fields): PreviewLine[] {
  if (payload.type === "BUTTONS") return [...headerLines(payload), line(String(payload.message ?? payload.bodyText ?? ""), "Insira o seu texto")];
  if (payload.type === LINK_BUTTON_TYPE) {
    const linkText = String(payload.ctaText ?? "").trim();
    const problem = linkButtonUrlProblem(String(payload.ctaUrl ?? ""));
    return [
      ...headerLines(payload),
      line(String(payload.message ?? ""), "Insira o seu texto"),
      !linkText ? { text: "Escreva o texto do botão de link", isEmpty: true } : problem ? { text: problem, isEmpty: true } : { text: `🔗 ${linkText}` },
    ];
  }
  if (payload.type === "IMAGE") return [line(String(payload.caption ?? "") || (payload.imageUrl ? "Imagem" : ""), "Escolha a imagem")];
  if (payload.type === "VIDEO") return [line(String(payload.caption ?? "") || (payload.videoUrl ? "Vídeo" : ""), "Escolha o vídeo")];
  if (payload.type === "AUDIO") return [line(payload.audioUrl ? `Áudio: ${String(payload.fileName ?? "") || "arquivo"}` : "", "Escolha o áudio")];
  if (payload.type === "DOCUMENT") return [line(String(payload.fileName ?? "") || (payload.documentUrl ? "Arquivo" : ""), "Escolha o arquivo")];
  return [line(String(payload.message ?? ""), "Insira o seu texto")];
}

/** Público restrito do fluxo (spec 0154): vazio fica marcado como incompleto. */
function audienceLines(audience: FlowAudience): PreviewLine[] {
  if (audience.kind === "TAGS") {
    const count = audience.tagIds.length;
    return [line(count > 0 ? `Só leads com ${count === 1 ? "1 etiqueta" : `${count} etiquetas`}` : "", "Escolha as etiquetas do público")];
  }
  if (audience.kind === "MEMBERS") {
    const count = audience.userIds.length;
    return [line(count > 0 ? `Só ${count === 1 ? "1 membro" : `${count} membros`} da equipe` : "", "Escolha os membros do público")];
  }
  return [];
}

/** Avisar a equipe (spec 0156): quem recebe e o texto; sem ninguém ou sem texto fica marcado como incompleto (CB-1). */
function notifyTeamLines(data: unknown): PreviewLine[] {
  const recipients = parseNotifyRecipients(data);
  const options = parseNotifyTeamOptions(data);
  if (!recipients) return [line(options.message, "Escreva o aviso")];
  const who = [
    ...(recipients.responsible ? ["Responsável pelo lead"] : []),
    ...(recipients.userIds.length > 0 ? [recipients.userIds.length === 1 ? "1 membro" : `${recipients.userIds.length} membros`] : []),
    ...(recipients.phones.length > 0 ? [recipients.phones.length === 1 ? "1 número" : `${recipients.phones.length} números`] : []),
  ].join(" + ");
  const invalidPhone = recipients.phones.find(hasInvalidTypedPhone);
  return [
    line(who ? `Para: ${who}` : "", "Escolha para quem vai o aviso"),
    ...(invalidPhone ? [{ text: `Número com formato errado: ${invalidPhone}`, isEmpty: true }] : []),
    line(options.message, "Escreva o aviso"),
    ...(options.shouldHandOff ? [{ text: "Passa a conversa para a equipe" }] : []),
    ...(options.includeAiSummary ? [{ text: "Com resumo da IA (2★)" }] : []),
  ];
}

export function blockPreview(nodeType: string, data: unknown): PreviewLine[] {
  const fields = asFields(data);
  switch (nodeType) {
    case "ATTENDANCE_START": {
      const entry = parseAttendanceEntry(data);
      const keywords = entry.mode === "KEYWORD" && entry.keywords.length > 0 ? `\n${entry.keywords.join(", ")}` : "";
      return [{ text: `${ATTENDANCE_ENTRY_LABELS[entry.mode]}${keywords}` }, ...audienceLines(entry.audience)];
    }
    case "SEND_MESSAGE": {
      const action = asFields(fields.action);
      const payload = asFields(action.payload);
      if (payload.type === "TEMPLATE") return [templateLine(payload, "Template: ", "template")];
      const fallbackTemplate = action.fallbackTemplate && typeof action.fallbackTemplate === "object" ? asFields(action.fallbackTemplate) : null;
      const savedReplyName = savedReplyVariableOf(data);
      const lines = [...messageLines(payload), ...(savedReplyName && payload.type === "BUTTONS" ? [{ text: `Guarda a resposta em {{vars.${savedReplyName}}}` }] : [])];
      return fallbackTemplate ? [...lines, templateLine(fallbackTemplate, "Fora da janela: ", "template reserva")] : lines;
    }
    case "ASK_QUESTION": {
      const config = parseAskQuestion(data);
      return [line(config.question, "Digite sua pergunta"), { text: `Resposta: ${ANSWER_TYPE_LABELS[config.answerType]}` }];
    }
    case "RANDOMIZER":
      return [{ text: `${parseRandomizerPaths(data).length} caminhos` }];
    case "WAIT": {
      const action = asFields(fields.action);
      const unit = String(action.type ?? "minutes").toLowerCase();
      return [{ text: `Esperar ${Number(action[unit] ?? 0)} ${WAIT_UNIT_LABELS[unit] ?? unit}` }];
    }
    case "CALL_WORKFLOW": {
      // O que vale é o id; o nome é só para o cartão e pode faltar (bloco montado pelo MCP antes de ganhar o nome).
      const isAutomation = fields.mode === HANDOFF_MODE;
      const hasTarget = typeof fields.workflowId === "string" && fields.workflowId.length > 0;
      const name = String(fields.workflowName ?? "") || (hasTarget ? (isAutomation ? "Automação escolhida" : "Fluxo escolhido") : "");
      return [line(name, isAutomation ? "Selecione a automação" : "Selecione o fluxo")];
    }
    case "AI_AGENT": {
      const config = parseAiAgent(data);
      return [line(config.goal || config.instructions, "Defina o objetivo da IA")];
    }
    case "DISTRIBUTE":
      return [{ text: "Rodízio de atendentes do número" }];
    case "NOTIFY_TEAM":
      return notifyTeamLines(data);
    case "HTTP_REQUEST": {
      const config = parseHttpRequest(data);
      const problem = httpRequestProblems(data)[0];
      return [
        problem ? { text: problem, isEmpty: true } : { text: `${config.method} ${config.endpoint}` },
        { text: `Resposta em {{vars.${config.variableName}}}` },
      ];
    }
    case "TAG": {
      const action = asFields(fields.action);
      const count = Array.isArray(action.tagsIds) ? action.tagsIds.length : 0;
      return [line(count > 0 ? `${action.type === "REMOVE" ? "Tirar" : "Adicionar"} ${count} etiqueta(s)` : "", "Selecione as etiquetas")];
    }
    case "FINISH_ATTENDANCE": {
      const { endFlow, columns } = parseColumnMove(data);
      const moved = Object.keys(columns).length;
      if (endFlow) return [{ text: moved > 0 ? `Encerra o fluxo e move de coluna` : "Encerra o fluxo do lead" }];
      return [line(moved > 0 ? `Coluna definida em ${moved} número(s)` : "", "Escolha a coluna de cada número")];
    }
    case "PROMO_ENROLL":
      return [{ text: "Regras com Aceito / Não aceito" }];
    case "PROMO_RECEIPT": {
      const config = parsePromoReceipt(data);
      return [{ text: config.sendDefaultReply ? "Responde com a mensagem da promoção" : "Sem resposta automática: use as variáveis" }];
    }
    case "PROMO_LOOKUP":
      return [{ text: parsePromoLookup(data).askPhone ? "Pede o celular e grava os pontos" : "Grava os pontos sem pedir o celular" }];
    default:
      return [];
  }
}
