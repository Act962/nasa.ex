import "server-only";

import {
  CopyObjectCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  ListObjectsV2Command,
  NoSuchKey,
} from "@aws-sdk/client-s3";

import { LeadSource, MessageStatus, WhatsAppInstanceStatus } from "@/generated/prisma/enums";
import prisma from "@/lib/prisma";
import { S3 } from "@/lib/s3-client";
import { waIdLookupVariants } from "@/features/tracking-chat/lib/providers/adapters/meta-cloud/normalize-phone";

/**
 * Importação do histórico do app do celular (spec 0182, RF-7 e RF-8). Grava direto no banco, sem passar pela
 * gravação das mensagens ao vivo: nada aqui chama IA, Fluxo de Atendimento, gatilhos, notificação ou Pusher.
 * Foi a forma mais segura de garantir o D-4, em vez de uma marca que cada efeito precisaria respeitar.
 */

type RawObject = Record<string, unknown>;

export const IMPORTED_LEAD_TAG_NAME = "importado-whatsapp";
/** Fases 0 e 1 da Meta: até 90 dias antes da conexão. Só elas criam lead (RF-8). A fase 2 nem é guardada. */
const LAST_PHASE_THAT_CREATES_LEADS = 1;
/** Janela do histórico importado: mensagem mais antiga que isso fica só no celular. */
const HISTORY_WINDOW_DAYS = 60;
const DAY_MS = 24 * 60 * 60 * 1000;
/** Arquivos do histórico não são baixados: a mensagem vira um aviso para ver no celular. */
const MEDIA_NOTICES: Record<string, string> = {
  image: "📷 Foto do histórico do WhatsApp. Veja no celular.",
  video: "🎥 Vídeo do histórico do WhatsApp. Veja no celular.",
  audio: "🎤 Áudio do histórico do WhatsApp. Ouça no celular.",
  document: "📄 Documento do histórico do WhatsApp. Veja no celular.",
  sticker: "Figurinha do histórico do WhatsApp. Veja no celular.",
  media_placeholder: "📎 Arquivo do histórico do WhatsApp. Veja no celular.",
};
const BUSINESS_SENDER_NAME = "WhatsApp Business";

interface HistoryInstance {
  id: string;
  trackingId: string;
  organizationId: string;
  status: WhatsAppInstanceStatus;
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
  try {
    const parsed: unknown = JSON.parse(text);
    return isObject(parsed) ? parsed : null;
  } catch (error) {
    // Arquivo corrompido não fica válido tentando de novo: sem isso, travaria a importação do número para sempre.
    if (!(error instanceof SyntaxError)) throw error;
    console.error("[coexistence] history_file_unreadable", { storageKey });
    return null;
  }
}

export async function deleteHistoryValue(storageKey: string): Promise<void> {
  await S3.send(new DeleteObjectCommand({ Bucket: process.env.NEXT_PUBLIC_S3_BUCKET_NAME_IMAGES, Key: storageKey }));
}

const HISTORY_BUCKET = () => process.env.NEXT_PUBLIC_S3_BUCKET_NAME_IMAGES;

/** Fila de um número: avisos guardados pelo webhook e ainda não reservados por nenhuma execução. */
export function historyStoragePrefix(instanceId: string): string {
  return `whatsapp-coexistence/history/${instanceId}/`;
}

/** Arquivos reservados por uma execução: outra execução do mesmo número não os enxerga. */
function historyProcessingPrefix(instanceId: string, runId: string): string {
  return `whatsapp-coexistence/history-processing/${instanceId}/${runId}/`;
}

/** Arquivos de uma execução que falhou em todas as tentativas: ficam fora da fila, para olhar à mão. */
function historyFailedPrefix(instanceId: string): string {
  return `whatsapp-coexistence/history-failed/${instanceId}/`;
}

function fileNameOf(storageKey: string): string {
  return storageKey.slice(storageKey.lastIndexOf("/") + 1);
}

async function listKeys(prefix: string, maxKeys?: number): Promise<string[]> {
  const keys: string[] = [];
  let continuationToken: string | undefined;
  do {
    const response = await S3.send(
      new ListObjectsV2Command({
        Bucket: HISTORY_BUCKET(),
        Prefix: prefix,
        ContinuationToken: continuationToken,
        ...(maxKeys ? { MaxKeys: maxKeys - keys.length } : {}),
      }),
    );
    for (const object of response.Contents ?? []) if (object.Key) keys.push(object.Key);
    continuationToken = response.IsTruncated ? response.NextContinuationToken : undefined;
  } while (continuationToken && (!maxKeys || keys.length < maxKeys));
  return keys.sort();
}

async function moveHistoryValue(fromKey: string, toKey: string): Promise<void> {
  const isCopied = await S3.send(
    new CopyObjectCommand({ Bucket: HISTORY_BUCKET(), CopySource: `${HISTORY_BUCKET()}/${encodeURI(fromKey)}`, Key: toKey }),
  ).then(
    () => true,
    (error: unknown) => {
      // Origem já não existe: o passo está sendo repetido e este arquivo já foi movido. Sem isso, a repetição falha
      // sempre e a execução inteira vai para a quarentena.
      if (error instanceof Error && error.name === "NoSuchKey") return false;
      throw error;
    },
  );
  if (isCopied) await deleteHistoryValue(fromKey);
}

export async function hasPendingHistory(instanceId: string): Promise<boolean> {
  return (await listKeys(historyStoragePrefix(instanceId), 1)).length > 0;
}

export async function discardPendingHistory(instanceId: string): Promise<void> {
  const keys = await listKeys(historyStoragePrefix(instanceId));
  await Promise.all(keys.map((key) => deleteHistoryValue(key)));
}

/**
 * Reserva até `limit` arquivos da fila para a execução, movendo-os para a pasta dela. Idempotente: repetido depois
 * de uma falha no meio, completa a reserva e devolve tudo o que a execução já tem.
 */
export async function claimHistoryFiles(instanceId: string, runId: string, limit: number): Promise<string[]> {
  const processingPrefix = historyProcessingPrefix(instanceId, runId);
  const alreadyClaimed = await listKeys(processingPrefix);
  const remaining = limit - alreadyClaimed.length;
  if (remaining > 0) {
    const pendingKeys = await listKeys(historyStoragePrefix(instanceId), remaining);
    await Promise.all(pendingKeys.map((key) => moveHistoryValue(key, `${processingPrefix}${fileNameOf(key)}`)));
  }
  return listKeys(processingPrefix);
}

/** Devolve à fila os arquivos reservados que a execução não chegou a importar. */
export async function releaseHistoryFiles(instanceId: string, storageKeys: string[]): Promise<void> {
  await Promise.all(
    storageKeys.map((key) => moveHistoryValue(key, `${historyStoragePrefix(instanceId)}${fileNameOf(key)}`)),
  );
}

/** Marca no nome de arquivo que já voltou uma vez para a fila depois de uma execução que falhou. */
const RETRIED_FILE_MARK = "retry-";

/**
 * Arquivos de uma execução que falhou em todas as tentativas. Na primeira vez voltam para a fila, marcados: a falha
 * pode ter sido passageira (banco ou R2 fora por alguns minutos) e a Meta não manda o histórico de novo. Se falharem
 * outra vez, saem da fila para `history-failed/`, para um arquivo ruim não travar o resto do número.
 */
export async function handleFailedRunFiles(
  instanceId: string,
  runId: string,
): Promise<{ requeuedFiles: number; quarantinedFiles: number }> {
  const keys = await listKeys(historyProcessingPrefix(instanceId, runId));
  let requeuedFiles = 0;
  let quarantinedFiles = 0;
  await Promise.all(
    keys.map(async (key) => {
      const fileName = fileNameOf(key);
      if (fileName.startsWith(RETRIED_FILE_MARK)) {
        await moveHistoryValue(key, `${historyFailedPrefix(instanceId)}${runId}-${fileName}`);
        quarantinedFiles += 1;
        return;
      }
      await moveHistoryValue(key, `${historyStoragePrefix(instanceId)}${RETRIED_FILE_MARK}${fileName}`);
      requeuedFiles += 1;
    }),
  );
  return { requeuedFiles, quarantinedFiles };
}

export async function loadHistoryInstance(instanceId: string): Promise<HistoryInstance | null> {
  return prisma.whatsAppInstance.findUnique({
    where: { id: instanceId },
    select: { id: true, trackingId: true, organizationId: true, status: true },
  });
}

/** Avisos que a Meta manda no histórico sem conteúdo de conversa (falha ao ler a mensagem no celular). */
const NON_CONTENT_TYPES = new Set(["errors", "unsupported"]);

export interface HistoryThread {
  phone: string;
  phase: number;
  messages: RawObject[];
}

/**
 * Corta o aviso de histórico para a janela importada: sai a fase 2 (90 a 180 dias) e, nas fases 0 e 1, as mensagens
 * com mais de 60 dias. Roda no webhook, antes de guardar: o que fica de fora não gasta R2 nem Inngest.
 * `null` quando não sobra nenhuma conversa.
 */
export function trimHistoryToWindow(value: RawObject, nowMs: number): RawObject | null {
  const cutoffSeconds = (nowMs - HISTORY_WINDOW_DAYS * DAY_MS) / 1000;
  const chunks = Array.isArray(value.history) ? value.history : [];
  const keptChunks: RawObject[] = [];
  for (const chunk of chunks) {
    if (!isObject(chunk) || !isObject(chunk.metadata) || typeof chunk.metadata.phase !== "number") continue;
    if (chunk.metadata.phase > LAST_PHASE_THAT_CREATES_LEADS) continue;
    const threads = (Array.isArray(chunk.threads) ? chunk.threads : []).flatMap((thread) => {
      if (!isObject(thread) || !Array.isArray(thread.messages)) return [];
      const messages = thread.messages.filter(
        (message) => isObject(message) && Number(message.timestamp) >= cutoffSeconds,
      );
      return messages.length > 0 ? [{ ...thread, messages }] : [];
    });
    if (threads.length > 0) keptChunks.push({ ...chunk, threads });
  }
  if (keptChunks.length === 0) return null;
  const trimmed = { ...value, history: keptChunks };
  return extractHistoryThreads(trimmed).length > 0 ? trimmed : null;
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

function describeMessage(message: RawObject): string {
  const type = String(message.type);
  const content = isObject(message[type]) ? (message[type] as RawObject) : null;
  if (type === "text" && typeof content?.body === "string") return content.body;
  const mediaNotice = MEDIA_NOTICES[type];
  const caption = typeof content?.caption === "string" ? content.caption.trim() : "";
  if (mediaNotice) return caption ? `${mediaNotice}\n\n${caption}` : mediaNotice;
  if (caption) return caption;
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

  if (lead?.conversation) return { conversationId: lead.conversation.id, leadName: lead.name ?? thread.phone };

  // Lead movido de funil ou com o telefone editado: a conversa do número já existe e criar outra derrubaria o lote.
  const existingConversation = await prisma.conversation.findUnique({
    where: { remoteJid_trackingId: { remoteJid, trackingId: instance.trackingId } },
    select: { id: true, lead: { select: { name: true } } },
  });
  if (existingConversation) {
    return { conversationId: existingConversation.id, leadName: existingConversation.lead.name ?? thread.phone };
  }

  if (lead) {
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
