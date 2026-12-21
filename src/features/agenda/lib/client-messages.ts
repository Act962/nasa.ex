// Mensagens automáticas ao cliente da agenda (spec 0185): textos padrão, variáveis e status. Usado no servidor e na tela.
import type { AgendaClientMessageKind, AppointmentMessageStatus } from "@/generated/prisma/enums";

export const CLIENT_MESSAGE_KINDS = ["BOOKED", "CONFIRMATION", "REMINDER", "RESCHEDULED", "CANCELLED"] as const satisfies readonly AgendaClientMessageKind[];

/** Mensagens que saem antes do horário; as outras saem na hora da mudança. */
export const BEFORE_START_KINDS: readonly AgendaClientMessageKind[] = ["CONFIRMATION", "REMINDER"];

export const MINUTES_BEFORE_OPTIONS = [
  { minutes: 120, label: "2 h antes" },
  { minutes: 360, label: "6 h antes" },
  { minutes: 1440, label: "1 dia antes" },
  { minutes: 2880, label: "2 dias antes" },
] as const;

interface ClientMessageDefinition {
  label: string;
  description: string;
  defaultText: string;
  defaultMinutesBefore: number | null;
}

export const CLIENT_MESSAGE_DEFINITIONS: Record<AgendaClientMessageKind, ClientMessageDefinition> = {
  BOOKED: {
    label: "Agendou",
    description: "Na hora · confirma dia, hora e link para remarcar",
    defaultText: "Olá, {nome}! ✅\nSeu horário na *{agenda}* está marcado para {data} às {hora}.\nPara remarcar ou cancelar: {link_remarcar}",
    defaultMinutesBefore: null,
  },
  CONFIRMATION: {
    label: "Confirmação",
    description: "Pede para o cliente confirmar",
    defaultText: "Olá, {nome}! 👋\nSeu horário na *{agenda}* é {data} às {hora}.\nVocê confirma sua presença?",
    defaultMinutesBefore: 1440,
  },
  REMINDER: {
    label: "Lembrete",
    description: "Lembra o cliente do horário",
    defaultText: "Oi, {nome}! Passando para lembrar do seu horário na *{agenda}*: {data} às {hora}. Até já!",
    defaultMinutesBefore: 120,
  },
  RESCHEDULED: {
    label: "Remarcou",
    description: "Na hora · novo dia e hora",
    defaultText: "Olá, {nome}! Seu horário na *{agenda}* foi remarcado para {data} às {hora}.\nPara mudar de novo: {link_remarcar}",
    defaultMinutesBefore: null,
  },
  CANCELLED: {
    label: "Cancelou",
    description: "Na hora · link para marcar de novo",
    defaultText: "Olá, {nome}. Seu horário na *{agenda}* de {data} às {hora} foi cancelado.\nSe quiser marcar outro: {link_remarcar}",
    defaultMinutesBefore: null,
  },
};

export const CLIENT_MESSAGE_VARIABLES = [
  { key: "nome", label: "Primeiro nome" },
  { key: "data", label: "Data" },
  { key: "hora", label: "Hora" },
  { key: "data_hora", label: "Data e hora" },
  { key: "agenda", label: "Agenda" },
  { key: "link_remarcar", label: "Link para remarcar" },
] as const;

export type ClientMessageVariableKey = (typeof CLIENT_MESSAGE_VARIABLES)[number]["key"];
export type ClientMessageValues = Record<ClientMessageVariableKey, string>;

export const SAMPLE_CLIENT_MESSAGE_VALUES: ClientMessageValues = {
  nome: "Suellen",
  data: "07/05",
  hora: "10:00",
  data_hora: "07/05 às 10:00",
  agenda: "Reunião do time",
  link_remarcar: "orbita.app/a/x7k2",
};

export function renderClientMessage(text: string, values: ClientMessageValues): string {
  return text.replace(/\{(\w+)\}/g, (placeholder, key: string) =>
    key in values ? values[key as ClientMessageVariableKey] : placeholder,
  );
}

/** Programada que passou deste tempo sem sair: o envio automático travou (ex.: Inngest fora) e a equipe pode mandar na hora. */
export const OVERDUE_AFTER_MS = 10 * 60_000;

export function isAppointmentMessageOverdue(message: { status: AppointmentMessageStatus; scheduledFor: Date | string }, now = Date.now()): boolean {
  const isPending = message.status === "SCHEDULED" || message.status === "SENDING";
  return isPending && new Date(message.scheduledFor).getTime() < now - OVERDUE_AFTER_MS;
}

export const APPOINTMENT_MESSAGE_STATUS_LABELS: Record<AppointmentMessageStatus, string> = {
  SCHEDULED: "Programada",
  SENDING: "Enviando",
  SENT: "Enviada",
  DELIVERED: "Entregue",
  READ: "Lida",
  FAILED: "Falhou",
  SKIPPED: "Não enviada",
};
