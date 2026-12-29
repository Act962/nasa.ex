// Ligação atendida pela equipe no Chat (spec 0202): nomes e formatos compartilhados entre servidor e navegador.

export const HUMAN_CALL_EVENTS = {
  ringing: "human-call:ringing",
  taken: "human-call:taken",
  ended: "human-call:ended",
} as const;

export type HumanCallStatus = "ringing" | "answered" | "completed" | "missed" | "dropped" | "failed";

export interface HumanCallRingingPayload {
  messageId: string;
  conversationId: string;
  leadId: string;
  leadName: string;
  callerPhone: string;
  trackingName: string;
  /** Oferta de áudio da Meta: o navegador monta a resposta a partir dela. */
  sdpOffer: string;
  ringUntil: number;
  maxMinutes: number;
}

export interface HumanCallTakenPayload {
  messageId: string;
  answeredByUserId: string;
  answeredByName: string;
}

export interface HumanCallEndedPayload {
  messageId: string;
  status: HumanCallStatus;
}

export function isHumanCallsEnabled(): boolean {
  return process.env.NEXT_PUBLIC_CHAT_HUMAN_CALLS === "true";
}
