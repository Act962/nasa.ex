import "server-only";

import { decryptSecret } from "@/lib/crypto";
import prisma from "@/lib/prisma";
import { requestSmbAppDataSync } from "@/http/whats-oficial";

/** A Meta só aceita pedir a agenda e o histórico nas 24 h depois da conexão (spec 0182, RF-5). */
export const COEXISTENCE_SYNC_WINDOW_MS = 24 * 60 * 60 * 1000;

export type CoexistenceSyncOutcome = "requested" | "already_requested" | "not_coexistence" | "failed";

/**
 * Pede à Meta o histórico e a agenda do app do celular de um número em coexistência, uma vez por conexão.
 * A marca `metaCoexistenceSyncRequestedAt` é reservada antes do pedido, para dois pedidos simultâneos não
 * chegarem à Meta. Se o pedido do histórico falhar, a marca é liberada e o botão de tentar de novo aparece
 * (CB-9). O histórico vai primeiro: perder a agenda só deixa nomes de lead sem atualizar.
 */
export async function requestCoexistenceSync(instanceId: string): Promise<CoexistenceSyncOutcome> {
  const instance = await prisma.whatsAppInstance.findUnique({
    where: { id: instanceId },
    select: { metaCoexistence: true, metaAccessToken: true, metaPhoneNumberId: true },
  });
  if (!instance?.metaCoexistence || !instance.metaAccessToken || !instance.metaPhoneNumberId) {
    return "not_coexistence";
  }

  const claim = await prisma.whatsAppInstance.updateMany({
    where: { id: instanceId, metaCoexistence: true, metaCoexistenceSyncRequestedAt: null },
    data: { metaCoexistenceSyncRequestedAt: new Date() },
  });
  if (claim.count === 0) return "already_requested";

  const accessToken = decryptSecret(instance.metaAccessToken);
  const phoneNumberId = instance.metaPhoneNumberId;

  try {
    const historyRequest = await requestSmbAppDataSync({ phoneNumberId, accessToken, syncType: "history" });
    console.log("[coexistence-sync] history_requested", { instanceId, requestId: historyRequest.request_id });
  } catch (error) {
    await prisma.whatsAppInstance.update({
      where: { id: instanceId },
      data: { metaCoexistenceSyncRequestedAt: null },
    });
    console.error("[coexistence-sync] history_request_failed", {
      instanceId,
      error: error instanceof Error ? error.message : String(error),
    });
    return "failed";
  }

  try {
    const contactsRequest = await requestSmbAppDataSync({ phoneNumberId, accessToken, syncType: "smb_app_state_sync" });
    console.log("[coexistence-sync] contacts_requested", { instanceId, requestId: contactsRequest.request_id });
  } catch (error) {
    console.error("[coexistence-sync] contacts_request_failed", {
      instanceId,
      error: error instanceof Error ? error.message : String(error),
    });
  }
  return "requested";
}
