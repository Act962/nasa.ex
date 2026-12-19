import "server-only";

import { DeleteObjectCommand, GetObjectCommand, ListObjectsV2Command, NoSuchKey } from "@aws-sdk/client-s3";

import { LeadSource, MessageStatus, WhatsAppInstanceStatus } from "@/generated/prisma/enums";
import prisma from "@/lib/prisma";
import { S3 } from "@/lib/s3-client";
import { decryptSecret } from "@/lib/crypto";
import { buildMetaDownloadInboundMedia } from "@/features/tracking-chat/lib/inbound/meta-strategies";
import { waIdLookupVariants } from "@/features/tracking-chat/lib/providers/adapters/meta-cloud/normalize-phone";
import type { CanonicalInboundMedia } from "@/features/tracking-chat/lib/providers/types";

/**
 * Importação do histórico do app do celular (spec 0182, RF-7 e RF-8). Grava direto no banco, sem passar pela
 * gravação das mensagens ao vivo: nada aqui chama IA, Fluxo de Atendimento, gatilhos, notificação ou Pusher.
 * Foi a forma mais segura de garantir o D-4, em vez de uma marca que cada efeito precisaria respeitar.
 */

type RawObject = Record<string, unknown>;

export const IMPORTED_LEAD_TAG_NAME = "importado-whatsapp";
/** Fases 0 e 1 da Meta: até 90 dias antes da conexão. Só elas criam lead (RF-8). */
const LAST_PHASE_THAT_CREATES_LEADS = 1;
const MEDIA_KINDS = new Set(["image", "video", "audio", "document", "sticker"]);
const BUSINESS_SENDER_NAME = "WhatsApp Business";

interface HistoryInstance {
  id: string;
  trackingId: string;
  organizationId: string;
  status: WhatsAppInstanceStatus;
  metaAccessToken: string | null;
}

function isObject(value: unknown): value is RawObject {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function toDigits(value: unknown): string {
  return typeof value === "string" ? value.replace(/\D/g, "") : "";
}

/** `null` quando o arquivo já foi apagado: outra execução do mesmo número pode tê-lo importado antes. */
export async function loadHistoryValue(storageKey: string): Promise<RawObject | null> {
  const response = await S3.send(
    new GetObjectCommand({ Bucket: process.env.NEXT_PUBLIC_S3_BUCKET_NAME_IMAGES, Key: storageKey }),
  ).catch((error: unknown) => {
    if (error instanceof NoSuchKey) return null;
    throw error;
  });
  if (!response) return null;
  const text = await response.Body?.transformToString();
  if (!text) return null;
  const parsed: unknown = JSON.parse(text);
  return isObject(parsed) ? parsed : null;
}

export async function deleteHistoryValue(storageKey: string): Promise<void> {
  await S3.send(new DeleteObjectCommand({ Bucket: process.env.NEXT_PUBLIC_S3_BUCKET_NAME_IMAGES, Key: storageKey }));
}

/** Pasta do R2 com os avisos de histórico ainda não importados de um número. */
export function historyStoragePrefix(instanceId: string): string {
  return `whatsapp-coexistence/history/${instanceId}/`;
}

/** Todos os avisos guardados de um número: a importação junta todos numa execução só. */
export async function listHistoryStorageKeys(instanceId: string): Promise<string[]> {
  const keys: string[] = [];
  let continuationToken: string | undefined;
  do {
    const response = await S3.send(
      new ListObjectsV2Command({
        Bucket: process.env.NEXT_PUBLIC_S3_BUCKET_NAME_IMAGES,
        Prefix: historyStoragePrefix(instanceId),
        ContinuationToken: continuationToken,
      }),
    );
    for (const object of response.Contents ?? []) if (object.Key) keys.push(object.Key);
    continuationToken = response.IsTruncated ? response.NextContinuationToken : undefined;
  } while (continuationToken);
  return keys.sort();
}

export async function loadHistoryInstance(instanceId: string): Promise<HistoryInstance | null> {
  return prisma.whatsAppInstance.findUnique({
    where: { id: instanceId },
    select: { id: true, trackingId: true, organizationId: true, status: true, metaAccessToken: true },
  });
}

/** Avisos que a Meta manda no histórico sem conteúdo de conversa (falha ao ler a mensagem no celular). */
const NON_CONTENT_TYPES = new Set(["errors", "unsupported"]);

export interface HistoryThread {
  phone: string;
  phase: number;
  messages: RawObject[];
}

/** Conversas do aviso de histórico, já com o telefone do cliente e a fase. Sem telefone, fica de fora (CB-6). */
export function extractHistoryThreads(value: RawObject): HistoryThread[] {
  const threads: HistoryThread[] = [];
  const chunks = Array.isArray(value.history) ? value.history : [];
  for (const chunk of chunks) {
    if (!isObject(chunk)) continue;
    const phase = isObject(chunk.metadata) && typeof chunk.metadata.phase === "number" ? chunk.metadata.phase : 2;
    for (const thread of Array.isArray(chunk.threads) ? chunk.threads : []) {
      if (!isObject(thread)) continue;
      const phone = toDigits((isObject(thread.context) ? thread.context.wa_id : undefined) ?? thread.id);
      if (!phone) continue;
      const messages = Array.isArray(thread.messages)
        ? thread.messages.filter((message) => isObject(message) && !NON_CONTENT_TYPES.has(String(message.type)))
        : [];
      if (messages.length > 0) threads.push({ phone, phase, messages });
    }
  }
  return threads;
}

/** Mídias que chegam depois, num aviso `history` à parte, para mensagens dos últimos 14 dias (CA-12). */
export function extractHistoryMediaMessages(value: RawObject): RawObject[] {
  const lists = [value.messages, value.message_echoes];
  return lists.flatMap((list) =>
    Array.isArray(list) ? list.filter((message) => isObject(message) && MEDIA_KINDS.has(String(message.type))) : [],
  ) as RawObject[];
}

function describeMessage(message: RawObject): string {
  const type = String(message.type);
  const content = isObject(message[type]) ? (message[type] as RawObject) : null;
  if (type === "text" && typeof content?.body === "string") return content.body;
  if (typeof content?.caption === "string" && content.caption) return content.caption;
  if (type === "media_placeholder" || MEDIA_KINDS.has(type)) return "[mídia]";
  if (type === "location") return "[localização]";
  return `[${type}]`;
}

async function ensureImportedTagId(instance: HistoryInstance): Promise<string> {
  const tag = await prisma.tag.upsert({
    where: {
      name_organizationId_trackingId: {
        name: IMPORTED_LEAD_TAG_NAME,
        organizationId: instance.organizationId,
        trackingId: instance.trackingId,
      },
    },
    update: {},
    create: {
      name: IMPORTED_LEAD_TAG_NAME,
      slug: IMPORTED_LEAD_TAG_NAME,
      organizationId: instance.organizationId,
      trackingId: instance.trackingId,
      description: "Lead criado pelo histórico do app WhatsApp Business (coexistência).",
    },
    select: { id: true },
  });
  return tag.id;
}

async function findOrCreateHistoryConversation(
  instance: HistoryInstance,
  thread: HistoryThread,
  firstStatusId: string,
  getTagId: () => Promise<string>,
): Promise<{ conversationId: string; leadName: string } | null> {
  const lead = await prisma.lead.findFirst({
    where: { trackingId: instance.trackingId, phone: { in: waIdLookupVariants(thread.phone) } },
    select: { id: true, name: true, conversation: { select: { id: true } } },
  });
  const remoteJid = `${thread.phone}@s.whatsapp.net`;
  const lastMessageSeconds = thread.messages.reduce(
    (latest, message) => Math.max(latest, Number(message.timestamp) || 0),
    0,
  );
  // Conversa antiga não pode subir para o topo da lista do chat como se fosse nova.
  const lastMessageAt = lastMessageSeconds > 0 ? new Date(lastMessageSeconds * 1000) : undefined;

  if (lead) {
    if (lead.conversation) return { conversationId: lead.conversation.id, leadName: lead.name ?? thread.phone };
    const conversation = await prisma.conversation.create({
      data: { remoteJid, trackingId: instance.trackingId, isActive: true, leadId: lead.id, lastMessageAt },
      select: { id: true },
    });
    return { conversationId: conversation.id, leadName: lead.name ?? thread.phone };
  }
  if (thread.phase > LAST_PHASE_THAT_CREATES_LEADS) return null;

  const created = await prisma.lead.create({
    data: {
      name: thread.phone,
      phone: thread.phone,
      statusId: firstStatusId,
      trackingId: instance.trackingId,
      source: LeadSource.WHATSAPP,
      // Conversa antiga: não entra como "aguardando atendimento".
      statusFlow: "FINISHED",
      ...(lastMessageAt ? { lastInboundAt: lastMessageAt } : {}),
      leadTags: { create: { tagId: await getTagId() } },
      conversation: { create: { remoteJid, trackingId: instance.trackingId, isActive: true, lastMessageAt } },
    },
    select: { conversation: { select: { id: true } } },
  });
  return created.conversation ? { conversationId: created.conversation.id, leadName: thread.phone } : null;
}

export interface HistoryImportCounts {
  importedMessages: number;
  createdOrMatchedConversations: number;
  skippedThreads: number;
}

/** Grava um lote de conversas do histórico. Idempotente pelo `wamid` (`skipDuplicates`), como pede o RNF-2. */
export async function importHistoryThreads(
  instance: HistoryInstance,
  threads: HistoryThread[],
): Promise<HistoryImportCounts> {
  const counts: HistoryImportCounts = { importedMessages: 0, createdOrMatchedConversations: 0, skippedThreads: 0 };
  const firstStatus = await prisma.status.findFirst({
    where: { trackingId: instance.trackingId },
    select: { id: true },
    orderBy: { order: "asc" },
  });
  if (!firstStatus) return { ...counts, skippedThreads: threads.length };

  let tagId: string | null = null;
  const getTagId = async () => (tagId ??= await ensureImportedTagId(instance));

  for (const thread of threads) {
    const target = await findOrCreateHistoryConversation(instance, thread, firstStatus.id, getTagId);
    if (!target) {
      counts.skippedThreads += 1;
      continue;
    }
    counts.createdOrMatchedConversations += 1;
    const customerPhoneVariants = waIdLookupVariants(thread.phone);
    const rows = thread.messages
      .filter((message) => typeof message.id === "string" && message.id.length > 0)
      .map((message) => {
        // Mensagem do cliente traz `from_user_id`; sem ele, confere o telefone em todas as grafias (9º dígito).
        const isFromCustomer =
          typeof message.from_user_id === "string" || customerPhoneVariants.includes(toDigits(message.from));
        const isFromBusiness = !isFromCustomer;
        const timestamp = Number(message.timestamp);
        return {
          messageId: message.id as string,
          conversationId: target.conversationId,
          fromMe: isFromBusiness,
          senderId: isFromBusiness ? null : thread.phone,
          senderName: isFromBusiness ? BUSINESS_SENDER_NAME : target.leadName,
          body: describeMessage(message),
          status: MessageStatus.SEEN,
          createdAt: Number.isFinite(timestamp) && timestamp > 0 ? new Date(timestamp * 1000) : new Date(),
        };
      });
    if (rows.length === 0) continue;
    const result = await prisma.message.createMany({ data: rows, skipDuplicates: true });
    counts.importedMessages += result.count;
  }
  return counts;
}

export interface HistoryMediaCounts {
  attached: number;
  /** Mídia cuja mensagem ainda não foi importada: o aviso da mídia pode chegar antes do da conversa. */
  missing: number;
}

/** Completa com o arquivo as mensagens "[mídia]" já importadas (CA-12). Mensagem já com arquivo é pulada. */
export async function attachHistoryMedia(
  instance: HistoryInstance,
  mediaMessages: RawObject[],
): Promise<HistoryMediaCounts> {
  const counts: HistoryMediaCounts = { attached: 0, missing: 0 };
  if (!instance.metaAccessToken || mediaMessages.length === 0) return counts;
  const download = buildMetaDownloadInboundMedia(decryptSecret(instance.metaAccessToken));
  for (const message of mediaMessages) {
    const kind = String(message.type) as CanonicalInboundMedia["kind"];
    const content = isObject(message[kind]) ? (message[kind] as RawObject) : null;
    if (typeof message.id !== "string" || typeof content?.id !== "string") continue;
    const stored = await prisma.message.findUnique({
      where: { messageId: message.id },
      select: { id: true, mediaUrl: true },
    });
    if (!stored) {
      counts.missing += 1;
      continue;
    }
    if (stored.mediaUrl) continue;
    const canonical: CanonicalInboundMedia = {
      type: "media",
      kind,
      mediaId: content.id,
      mimetype: typeof content.mime_type === "string" ? content.mime_type : undefined,
      caption: typeof content.caption === "string" ? content.caption : undefined,
      fileName: typeof content.filename === "string" ? content.filename : undefined,
      externalMessageId: message.id,
      sentAt: new Date(Number(message.timestamp) * 1000),
      sender: { phone: toDigits(message.from), fromMe: false },
      instance: { externalId: instance.id },
    };
    const upload = await download(canonical);
    if (!upload) continue;
    await prisma.message.update({
      where: { id: stored.id },
      data: {
        mediaUrl: upload.key,
        mimetype: upload.mimetype,
        fileName: upload.fileName ?? canonical.fileName ?? null,
        ...(canonical.caption ? { body: canonical.caption } : {}),
      },
    });
    counts.attached += 1;
  }
  return counts;
}
