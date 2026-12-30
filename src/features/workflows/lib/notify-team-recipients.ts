// Para quem o bloco "Avisar a equipe" manda no FlowAstro (spec 0156, RF-5). Sem `server-only`: o editor, o MCP e o
// executor leem o mesmo formato. Nó antigo (`target: "RESPONSIBLE" | "USER"`, sem `recipients`) segue o caminho de
// antes (RF-9).
import { normalizeWhatsappPhoneBr } from "@/utils/format-phone";

export const MAX_NOTIFY_MEMBERS = 10;
export const MAX_NOTIFY_PHONES = 5;

export interface NotifyRecipients {
  /** Responsável pelo lead na hora do aviso (o que a Distribuição escolheu). */
  responsible: boolean;
  userIds: string[];
  /** Números digitados; aceitam variável, como `{{vars.telefone}}`. */
  phones: string[];
}

type Fields = Record<string, unknown>;

function asFields(value: unknown): Fields {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Fields) : {};
}

function stringList(value: unknown, limit: number): string[] {
  return Array.isArray(value)
    ? [...new Set(value.filter((item): item is string => typeof item === "string" && item.trim().length > 0).map((item) => item.trim()))].slice(0, limit)
    : [];
}

/** `null` = nó no formato antigo, sem `recipients`. */
export function parseNotifyRecipients(data: unknown): NotifyRecipients | null {
  const raw = asFields(data).recipients;
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const fields = raw as Fields;
  return {
    responsible: fields.responsible === true,
    userIds: stringList(fields.userIds, MAX_NOTIFY_MEMBERS),
    phones: stringList(fields.phones, MAX_NOTIFY_PHONES),
  };
}

export function hasNotifyRecipient(recipients: NotifyRecipients): boolean {
  return recipients.responsible || recipients.userIds.length > 0 || recipients.phones.length > 0;
}

/** Número digitado já no formato do WhatsApp (55 + DDD + número); `null` quando não parece um telefone. */
export function toNotifyPhone(raw: string): string | null {
  return normalizeWhatsappPhoneBr(raw);
}

/** Número digitado sem variável e com formato errado: o editor avisa antes de ligar (CB-5). */
export function hasInvalidTypedPhone(phone: string): boolean {
  return !phone.includes("{{") && toNotifyPhone(phone) === null;
}

export interface NotifyTeamOptions {
  message: string;
  /** Membros também por WhatsApp, pelo número do fluxo. Padrão: sim. Números digitados só recebem por WhatsApp. */
  sendWhatsApp: boolean;
  includeAiSummary: boolean;
  /** Passa a conversa à equipe: IA e fluxos esperam até alguém responder (spec 0139, RF-19). Padrão: não. */
  shouldHandOff: boolean;
}

export function parseNotifyTeamOptions(data: unknown): NotifyTeamOptions {
  const fields = asFields(data);
  return {
    message: typeof fields.message === "string" ? fields.message : "",
    sendWhatsApp: fields.sendWhatsApp !== false,
    includeAiSummary: fields.includeAiSummary === true,
    shouldHandOff: fields.shouldHandOff === true,
  };
}
