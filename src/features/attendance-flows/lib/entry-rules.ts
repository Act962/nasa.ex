// Como o cliente entra num Fluxo de Atendimento (spec 0139, RF-4/RF-5). Sem `server-only`: o editor usa as mesmas regras.

export const ATTENDANCE_ENTRY_MODES = ["WELCOME", "KEYWORD", "DEFAULT", "BROADCAST", "BIRTHDAY"] as const;
export type AttendanceEntryMode = (typeof ATTENDANCE_ENTRY_MODES)[number];

export const ATTENDANCE_ENTRY_LABELS: Record<AttendanceEntryMode, string> = {
  WELCOME: "Boas-vindas (primeira mensagem do contato)",
  KEYWORD: "Palavra-chave",
  DEFAULT: "Resposta padrão (nenhuma outra regra pegou)",
  BROADCAST: "Só por disparo",
  BIRTHDAY: "Aniversário do cliente (no dia, às 9h)",
};

export type KeywordMatchMode = "EXACT" | "CONTAINS";

export const FLOW_AUDIENCE_KINDS = ["ALL", "TAGS", "MEMBERS"] as const;
export type FlowAudienceKind = (typeof FLOW_AUDIENCE_KINDS)[number];

export const FLOW_AUDIENCE_LABELS: Record<FlowAudienceKind, string> = {
  ALL: "Todos",
  TAGS: "Só leads com etiqueta",
  MEMBERS: "Só membros da equipe",
};

/** Quem entra no fluxo (spec 0154, RF-1). Fora de "Todos", o contato do público só é atendido pelos fluxos dele. */
export interface FlowAudience {
  kind: FlowAudienceKind;
  tagIds: string[];
  userIds: string[];
}

export interface AttendanceEntry {
  mode: AttendanceEntryMode;
  keywords: string[];
  matchMode: KeywordMatchMode;
  audience: FlowAudience;
}

/** Quem mandou a mensagem: as etiquetas do lead e os membros da equipe com o mesmo telefone. */
export interface EntryContact {
  tagIds: string[];
  memberUserIds: string[];
}

type Fields = Record<string, unknown>;

function asFields(value: unknown): Fields {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Fields) : {};
}

/** Sem acento, maiúscula, pontuação e espaço sobrando: "Olá,  Mundo!" e "ola mundo" são as mesmas palavras. */
export function normalizeKeywordText(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

function stringList(value: unknown): string[] {
  return Array.isArray(value) ? [...new Set(value.filter((item): item is string => typeof item === "string" && item.length > 0))] : [];
}

export function parseFlowAudience(value: unknown): FlowAudience {
  const fields = asFields(value);
  const kind = FLOW_AUDIENCE_KINDS.includes(fields.kind as FlowAudienceKind) ? (fields.kind as FlowAudienceKind) : "ALL";
  return { kind, tagIds: stringList(fields.tagIds), userIds: stringList(fields.userIds) };
}

export function isRestrictedAudience(audience: FlowAudience): boolean {
  return audience.kind !== "ALL";
}

export function audienceIncludes(audience: FlowAudience, contact: EntryContact): boolean {
  if (audience.kind === "TAGS") return audience.tagIds.some((tagId) => contact.tagIds.includes(tagId));
  if (audience.kind === "MEMBERS") return audience.userIds.some((userId) => contact.memberUserIds.includes(userId));
  return true;
}

/**
 * Público restrito sem ninguém escolhido. Não pega nenhum contato, então pode ser salvo no meio da edição; só impede o
 * fluxo de ligar (spec 0154, RF-4).
 */
export function audienceProblem(audience: FlowAudience): string | null {
  if (audience.kind === "TAGS" && audience.tagIds.length === 0) return 'Escolha pelo menos uma etiqueta em "Quem entra neste fluxo", no bloco Início.';
  if (audience.kind === "MEMBERS" && audience.userIds.length === 0) return 'Escolha pelo menos um membro em "Quem entra neste fluxo", no bloco Início.';
  return null;
}

/** Dois públicos disputam com certeza o mesmo contato: os dois "Todos", ou a mesma etiqueta, ou o mesmo membro. */
function audiencesShareContact(first: FlowAudience, second: FlowAudience): boolean {
  if (first.kind === "ALL" || second.kind === "ALL") return first.kind === second.kind;
  if (first.kind !== second.kind) return false;
  const firstIds = first.kind === "TAGS" ? first.tagIds : first.userIds;
  const secondIds = second.kind === "TAGS" ? second.tagIds : second.userIds;
  return firstIds.some((id) => secondIds.includes(id));
}

export function parseAttendanceEntry(data: unknown): AttendanceEntry {
  const fields = asFields(data);
  const mode = ATTENDANCE_ENTRY_MODES.includes(fields.mode as AttendanceEntryMode) ? (fields.mode as AttendanceEntryMode) : "DEFAULT";
  const keywords = Array.isArray(fields.keywords)
    ? [...new Set((fields.keywords as unknown[]).map((keyword) => normalizeKeywordText(String(keyword ?? ""))).filter(Boolean))]
    : [];
  return { mode, keywords, matchMode: fields.matchMode === "EXACT" ? "EXACT" : "CONTAINS", audience: parseFlowAudience(fields.audience) };
}

export function matchesKeyword(entry: AttendanceEntry, messageText: string): boolean {
  if (entry.mode !== "KEYWORD" || entry.keywords.length === 0) return false;
  const text = normalizeKeywordText(messageText);
  if (!text) return false;
  if (entry.matchMode === "EXACT") return entry.keywords.includes(text);
  const paddedText = ` ${text} `;
  return entry.keywords.some((keyword) => paddedText.includes(` ${keyword} `));
}

export interface ActiveEntryOfFlow {
  workflowId: string;
  workflowName: string;
  entry: AttendanceEntry;
}

/**
 * Conflito de entrada entre fluxos ativos do mesmo número (RF-5): um só de Boas-vindas, um só de Resposta padrão e
 * nenhuma palavra-chave repetida, dentro do mesmo público (spec 0154, RF-4). Devolve a frase para o usuário, ou `null`.
 */
export function findEntryConflict(candidate: ActiveEntryOfFlow, others: ActiveEntryOfFlow[]): string | null {
  const rivals = others.filter((other) => other.workflowId !== candidate.workflowId && audiencesShareContact(candidate.entry.audience, other.entry.audience));
  if (candidate.entry.mode === "WELCOME" || candidate.entry.mode === "DEFAULT") {
    const rival = rivals.find((other) => other.entry.mode === candidate.entry.mode);
    if (rival) {
      const what = candidate.entry.mode === "WELCOME" ? "Boas-vindas" : "Resposta padrão";
      return `O fluxo "${rival.workflowName}" já é o de ${what} deste número. Desative-o antes.`;
    }
  }
  // Dois fluxos de aniversário no mesmo número mandariam duas mensagens ao mesmo cliente (spec 0163, CB-5).
  if (candidate.entry.mode === "BIRTHDAY") {
    const rival = rivals.find((other) => other.entry.mode === "BIRTHDAY");
    if (rival) return `O fluxo "${rival.workflowName}" já é o de aniversário deste número. Desative-o antes.`;
  }
  if (candidate.entry.mode === "KEYWORD") {
    if (candidate.entry.keywords.length === 0) return "Informe pelo menos uma palavra-chave no bloco Início.";
    for (const rival of rivals) {
      if (rival.entry.mode !== "KEYWORD") continue;
      const repeated = candidate.entry.keywords.find((keyword) => rival.entry.keywords.includes(keyword));
      if (repeated) return `A palavra-chave "${repeated}" já está no fluxo "${rival.workflowName}".`;
    }
  }
  return null;
}

/**
 * Fluxos que podem pegar a mensagem deste contato (spec 0154, RF-3): se ele está no público de algum fluxo restrito,
 * só esses; senão, só os de "Todos". O contato do público nunca cai no fluxo de todos (D-2).
 */
export function flowsForContact(flows: ActiveEntryOfFlow[], contact: EntryContact): ActiveEntryOfFlow[] {
  const ownFlows = flows.filter((flow) => isRestrictedAudience(flow.entry.audience) && audienceIncludes(flow.entry.audience, contact));
  if (ownFlows.length > 0) return ownFlows;
  return flows.filter((flow) => !isRestrictedAudience(flow.entry.audience));
}

/** Qual fluxo pega a mensagem, na ordem do RF-6: palavra-chave, boas-vindas, resposta padrão. */
export function pickEntryFlow(params: {
  flows: ActiveEntryOfFlow[];
  messageText: string;
  isFirstInbound: boolean;
  contact: EntryContact;
}): ActiveEntryOfFlow | null {
  const flows = flowsForContact(params.flows, params.contact);
  const byKeyword = flows.find((flow) => matchesKeyword(flow.entry, params.messageText));
  if (byKeyword) return byKeyword;
  if (params.isFirstInbound) {
    const welcome = flows.find((flow) => flow.entry.mode === "WELCOME");
    if (welcome) return welcome;
  }
  return flows.find((flow) => flow.entry.mode === "DEFAULT") ?? null;
}
