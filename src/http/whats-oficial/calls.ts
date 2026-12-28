"use server";
import { graphFetch } from "./client";

/**
 * Ações de chamada da Calling API (`POST /{phone-number-id}/calls`), spec 0086.
 *
 * `pre_accept` e `accept` levam a resposta de conexão de áudio (SDP) da empresa;
 * `reject` recusa sem tocar; `terminate` é obrigatório ao fim de toda chamada
 * atendida, mesmo quando o áudio já parou — é o que fecha a cobrança na Meta.
 */
export type OfficialCallAction = "pre_accept" | "accept" | "reject" | "terminate";

export async function sendOfficialCallAction(
  accessToken: string,
  phoneNumberId: string,
  params: { callId: string; action: OfficialCallAction; sdpAnswer?: string; recording?: OfficialCallRecording },
): Promise<void> {
  await graphFetch<unknown>(`/${phoneNumberId}/calls`, {
    method: "POST",
    accessToken,
    body: {
      messaging_product: "whatsapp",
      call_id: params.callId,
      action: params.action,
      ...(params.sdpAnswer ? { session: { sdp_type: "answer", sdp: params.sdpAnswer } } : {}),
      ...(params.recording
        ? {
            recording: {
              status: "ENABLED",
              purpose: params.recording.purpose,
              announcement_language: params.recording.announcementLanguage,
            },
          }
        : {}),
    },
  });
}

/** Gravação pela própria Meta (spec 0202, Parte G): ela toca o aviso para os dois lados antes de gravar. */
export interface OfficialCallRecording {
  purpose: string;
  announcementLanguage: string;
}

export type OfficialCallingStatus = "ENABLED" | "DISABLED";

/** Estado das ligações no número (`GET /{phone-number-id}/settings`), spec 0202 RF-13. */
export async function getOfficialCallingStatus(accessToken: string, phoneNumberId: string): Promise<OfficialCallingStatus | null> {
  const settings = await graphFetch<{ calling?: { status?: string } }>(`/${phoneNumberId}/settings`, { method: "GET", accessToken });
  const status = settings.calling?.status;
  return status === "ENABLED" || status === "DISABLED" ? status : null;
}

/** Liga as ligações no número pelo app da Órbita (Tech Provider), spec 0202 RF-13. */
export async function enableOfficialCalling(accessToken: string, phoneNumberId: string): Promise<void> {
  await graphFetch<unknown>(`/${phoneNumberId}/settings`, {
    method: "POST",
    accessToken,
    body: { calling: { status: "ENABLED" } },
  });
}
