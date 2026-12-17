"use server";
import { graphFetch } from "./client";

/**
 * Marca a mensagem recebida (e as anteriores da conversa) como lida: o cliente vê o visto azul.
 * Com `showTyping`, também mostra "digitando…" até a resposta sair ou por até 25 s.
 * Doc: https://developers.facebook.com/documentation/business-messaging/whatsapp/typing-indicators
 */
export async function markOfficialMessageRead(
  accessToken: string,
  phoneNumberId: string,
  input: { wamid: string; showTyping?: boolean },
): Promise<{ success: boolean }> {
  return graphFetch<{ success: boolean }>(`/${phoneNumberId}/messages`, {
    method: "POST",
    accessToken,
    body: {
      messaging_product: "whatsapp",
      status: "read",
      message_id: input.wamid,
      ...(input.showTyping ? { typing_indicator: { type: "text" } } : {}),
    },
  });
}
