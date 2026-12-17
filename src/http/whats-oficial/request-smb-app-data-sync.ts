"use server";

import { graphFetch } from "./client";
import type { SmbAppDataSyncResponse } from "./types";

interface RequestSmbAppDataSyncInput {
  phoneNumberId: string;
  accessToken: string;
  /** `smb_app_state_sync` pede a agenda; `history` pede até 6 meses de conversas. */
  syncType: "smb_app_state_sync" | "history";
}

/**
 * Pede à Meta a agenda ou o histórico do app WhatsApp Business de um número em coexistência (spec 0182).
 * A resposta só confirma o pedido: o conteúdo chega depois pelos webhooks `smb_app_state_sync` e `history`.
 * A Meta aceita cada tipo uma única vez por conexão, nas 24 h seguintes.
 */
export async function requestSmbAppDataSync(input: RequestSmbAppDataSyncInput): Promise<SmbAppDataSyncResponse> {
  return graphFetch<SmbAppDataSyncResponse>(`/${input.phoneNumberId}/smb_app_data`, {
    method: "POST",
    accessToken: input.accessToken,
    body: { messaging_product: "whatsapp", sync_type: input.syncType },
  });
}
