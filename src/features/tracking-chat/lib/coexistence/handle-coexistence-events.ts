import "server-only";

import { randomUUID } from "node:crypto";
import { PutObjectCommand } from "@aws-sdk/client-s3";

import { WhatsAppInstanceStatus, WhatsAppProvider } from "@/generated/prisma/enums";
import { inngest } from "@/inngest/client";
import prisma from "@/lib/prisma";
import { S3 } from "@/lib/s3-client";
import { invalidateOutboundProvider } from "@/features/tracking-chat/lib/providers/resolve-outbound-provider";
import { waIdLookupVariants } from "@/features/tracking-chat/lib/providers/adapters/meta-cloud/normalize-phone";
import { isPlaceholderLeadName } from "@/features/tracking-chat/lib/lead-placeholder-name";
import { historyStoragePrefix, trimHistoryToWindow } from "@/features/tracking-chat/lib/coexistence/import-history";

import type { CoexistenceAccountUpdate } from "./split-webhook-changes";

type RawObject = Record<string, unknown>;

export const COEXISTENCE_HISTORY_EVENT = "whatsapp/coexistence.history";
/** A Meta avisa assim quando o cliente não aceitou compartilhar o histórico (spec 0182, CA-11). */
const HISTORY_DECLINED_ERROR_CODE = 2593109;

const DISCONNECT_EVENTS = new Set(["PARTNER_REMOVED", "ACCOUNT_OFFBOARDED"]);
const RECONNECT_EVENTS = new Set(["ACCOUNT_RECONNECTED"]);

function isObject(value: unknown): value is RawObject {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

/**
 * Instâncias oficiais de uma WABA, para os avisos que não trazem `phone_number_id` (`account_update`). Uma WABA pode
 * ter vários números em funis diferentes: o aviso vale para todos eles.
 */
export async function findMetaInstancesByWabaId(wabaId: string) {
  return prisma.whatsAppInstance.findMany({
    where: { metaBusinessAccountId: wabaId, provider: WhatsAppProvider.META_CLOUD },
    select: { id: true, trackingId: true, organizationId: true, metaAppSecret: true, metaCoexistence: true },
  });
}

/** Desconexão ou reconexão do número feita pelo cliente no app do celular (RF-10). */
export async function applyCoexistenceAccountUpdates(
  instances: Array<{ id: string; trackingId: string }>,
  updates: CoexistenceAccountUpdate[],
): Promise<string[]> {
  const outcomes: string[] = [];
  for (const update of updates) {
    const nextStatus = DISCONNECT_EVENTS.has(update.event)
      ? WhatsAppInstanceStatus.DISCONNECTED
      : RECONNECT_EVENTS.has(update.event)
        ? WhatsAppInstanceStatus.CONNECTED
        : null;
    if (!nextStatus) {
      outcomes.push(`ignored:${update.event}`);
      continue;
    }
    await prisma.whatsAppInstance.updateMany({
      where: { id: { in: instances.map((instance) => instance.id) } },
      data: { status: nextStatus },
    });
    for (const instance of instances) invalidateOutboundProvider(instance.trackingId);
    console.log("[coexistence] account_update_applied", {
      instanceIds: instances.map((instance) => instance.id),
      event: update.event,
    });
    outcomes.push(`${update.event}:${nextStatus}`);
  }
  return outcomes;
}

/**
 * Agenda do celular (RF-9): só completa o nome de lead que já existe no funil do número e está sem nome.
 * Nunca cria lead. Volume baixo por aviso (a agenda chega em pedaços), por isso roda dentro do webhook.
 */
export async function applyCoexistenceContactSync(trackingId: string, stateSyncValues: RawObject[]): Promise<number> {
  let renamedCount = 0;
  for (const value of stateSyncValues) {
    const items = Array.isArray(value.state_sync) ? value.state_sync : [];
    for (const item of items) {
      if (!isObject(item) || item.type !== "contact" || item.action !== "add" || !isObject(item.contact)) continue;
      const phone = typeof item.contact.phone_number === "string" ? item.contact.phone_number.replace(/\D/g, "") : "";
      const fullName = typeof item.contact.full_name === "string" ? item.contact.full_name.trim() : "";
      if (!phone || !fullName) continue;
      const lead = await prisma.lead.findFirst({
        where: { trackingId, phone: { in: waIdLookupVariants(phone) } },
        select: { id: true, name: true },
      });
      if (!lead || !isPlaceholderLeadName(lead.name, phone)) continue;
      await prisma.lead.update({ where: { id: lead.id }, data: { name: fullName } });
      renamedCount += 1;
    }
  }
  return renamedCount;
}

/**
 * Guarda o histórico no R2 e avisa a importação (D-3): um aviso pode trazer milhares de mensagens e a Meta
 * pede para responder logo e processar depois. Histórico recusado pelo cliente (CA-11) ou fora da janela de 60 dias
 * não grava nada.
 */
export async function storeCoexistenceHistory(instanceId: string, historyValues: RawObject[]): Promise<number> {
  let storedCount = 0;
  for (const value of historyValues) {
    const chunks = Array.isArray(value.history) ? value.history : [];
    const isDeclined = chunks.some(
      (chunk) =>
        isObject(chunk) &&
        Array.isArray(chunk.errors) &&
        chunk.errors.some((error) => isObject(error) && error.code === HISTORY_DECLINED_ERROR_CODE),
    );
    if (isDeclined) {
      console.warn("[coexistence] history_declined_by_business", { instanceId });
      continue;
    }
    // Fora da janela de 60 dias, ou aviso só com arquivo (a Meta manda um por mídia): nada é guardado.
    const trimmedValue = trimHistoryToWindow(value, Date.now());
    if (!trimmedValue) continue;
    // Data na frente: a importação lê a pasta na ordem em que os avisos chegaram.
    const storageKey = `${historyStoragePrefix(instanceId)}${Date.now()}-${randomUUID()}.json`;
    await S3.send(
      new PutObjectCommand({
        Bucket: process.env.NEXT_PUBLIC_S3_BUCKET_NAME_IMAGES,
        Key: storageKey,
        Body: JSON.stringify(trimmedValue),
        ContentType: "application/json",
      }),
    );
    storedCount += 1;
  }
  // A Meta manda o histórico em muitos avisos (um por pedaço de conversas). O evento só acorda a importação,
  // que junta tudo o que estiver guardado do número (debounce na função): um por aviso, nunca um por pedaço.
  if (storedCount > 0) await inngest.send({ name: COEXISTENCE_HISTORY_EVENT, data: { instanceId } });
  return storedCount;
}
