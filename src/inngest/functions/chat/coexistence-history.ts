import { inngest } from "@/inngest/client";
import { COEXISTENCE_HISTORY_EVENT } from "@/features/tracking-chat/lib/coexistence/handle-coexistence-events";
import {
  attachHistoryMedia,
  deleteHistoryValue,
  extractHistoryMediaMessages,
  extractHistoryThreads,
  importHistoryThreads,
  listHistoryStorageKeys,
  loadHistoryInstance,
  loadHistoryValue,
} from "@/features/tracking-chat/lib/coexistence/import-history";

/** Conversas por passo: o passo fica curto mesmo com aviso grande. */
const THREADS_PER_STEP = 50;
/** Mídias por passo: cada uma baixa o arquivo da Meta e sobe para o R2. */
const MEDIA_PER_STEP = 25;
/** Espera para a conversa de uma mídia ser importada, quando o aviso da mídia chega antes. */
const MEDIA_RETRY_WAIT = "15m";

interface CoexistenceHistoryEventData {
  instanceId: string;
}

interface ThreadCursor {
  fileIndex: number;
  threadOffset: number;
}

type HistoryInstance = NonNullable<Awaited<ReturnType<typeof loadHistoryInstance>>>;

async function loadActiveInstance(instanceId: string): Promise<HistoryInstance | null> {
  const instance = await loadHistoryInstance(instanceId);
  // Desconectado pelo app no meio da sincronização: o resto é descartado (CB-7).
  return instance && instance.status !== "DISCONNECTED" ? instance : null;
}

/** Grava até THREADS_PER_STEP conversas a partir do cursor e devolve onde parou. */
async function importThreadsFrom(instanceId: string, storageKeys: string[], cursor: ThreadCursor) {
  const instance = await loadActiveInstance(instanceId);
  if (!instance) return { importedMessages: 0, next: null };
  let importedMessages = 0;
  let budget = THREADS_PER_STEP;
  let { fileIndex, threadOffset } = cursor;
  while (fileIndex < storageKeys.length && budget > 0) {
    const value = await loadHistoryValue(storageKeys[fileIndex]);
    const threads = value ? extractHistoryThreads(value) : [];
    const batch = threads.slice(threadOffset, threadOffset + budget);
    if (batch.length > 0) importedMessages += (await importHistoryThreads(instance, batch)).importedMessages;
    budget -= batch.length;
    threadOffset += batch.length;
    if (threadOffset >= threads.length) {
      fileIndex += 1;
      threadOffset = 0;
    }
  }
  const next = fileIndex < storageKeys.length ? { fileIndex, threadOffset } : null;
  return { importedMessages, next };
}

/** Completa as mídias de arquivos inteiros até somar MEDIA_PER_STEP; devolve os arquivos com mídia sem conversa. */
async function attachMediaFrom(instanceId: string, storageKeys: string[], startIndex: number) {
  const instance = await loadActiveInstance(instanceId);
  if (!instance) return { attached: 0, missingKeys: [] as string[], nextIndex: null };
  let attached = 0;
  let processedMedia = 0;
  const missingKeys: string[] = [];
  let fileIndex = startIndex;
  while (fileIndex < storageKeys.length && processedMedia < MEDIA_PER_STEP) {
    const value = await loadHistoryValue(storageKeys[fileIndex]);
    const mediaMessages = value ? extractHistoryMediaMessages(value) : [];
    if (mediaMessages.length > 0) {
      const counts = await attachHistoryMedia(instance, mediaMessages);
      attached += counts.attached;
      if (counts.missing > 0) missingKeys.push(storageKeys[fileIndex]);
      processedMedia += mediaMessages.length;
    }
    fileIndex += 1;
  }
  return { attached, missingKeys, nextIndex: fileIndex < storageKeys.length ? fileIndex : null };
}

/**
 * Importa o histórico da coexistência guardado no R2 (spec 0182, D-3). A Meta manda o histórico em centenas de avisos
 * (um por pedaço de conversas e um por mídia). O `debounce` por número junta essa rajada numa execução só, que lê
 * todos os arquivos guardados do número: uma execução a cada rajada, não uma por aviso. Um número de cada vez, para
 * dois pedaços do mesmo histórico não criarem o mesmo lead ao mesmo tempo.
 */
export const coexistenceHistoryImport = inngest.createFunction(
  {
    id: "whatsapp-coexistence-history-import",
    retries: 3,
    // Espera a rajada parar por 2 min; com avisos sem parar, roda no máximo a cada 15 min com o que já chegou.
    debounce: { key: "event.data.instanceId", period: "2m", timeout: "15m" },
    concurrency: { limit: 1, key: "event.data.instanceId" },
  },
  { event: COEXISTENCE_HISTORY_EVENT },
  async ({ event, step }) => {
    const { instanceId } = event.data as CoexistenceHistoryEventData;

    const storageKeys = await step.run("list-stored-history", async () => {
      const keys = await listHistoryStorageKeys(instanceId);
      if (keys.length > 0 && !(await loadActiveInstance(instanceId))) {
        await Promise.all(keys.map((key) => deleteHistoryValue(key)));
        return [];
      }
      return keys;
    });
    if (storageKeys.length === 0) return { files: 0, importedMessages: 0, attachedMedia: 0 };

    // Primeiro todas as conversas, depois as mídias: assim a mídia quase sempre já acha a mensagem dela.
    let importedMessages = 0;
    let threadCursor: ThreadCursor | null = { fileIndex: 0, threadOffset: 0 };
    for (let iteration = 0; threadCursor; iteration += 1) {
      const cursor: ThreadCursor = threadCursor;
      const result = await step.run(`import-threads-${iteration}`, () =>
        importThreadsFrom(instanceId, storageKeys, cursor),
      );
      importedMessages += result.importedMessages;
      threadCursor = result.next;
    }

    let attachedMedia = 0;
    const missingKeys: string[] = [];
    let mediaIndex: number | null = 0;
    for (let iteration = 0; mediaIndex !== null; iteration += 1) {
      const startIndex: number = mediaIndex;
      const result = await step.run(`attach-media-${iteration}`, () =>
        attachMediaFrom(instanceId, storageKeys, startIndex),
      );
      attachedMedia += result.attached;
      missingKeys.push(...result.missingKeys);
      mediaIndex = result.nextIndex;
    }

    const missingKeySet = new Set(missingKeys);
    await step.run("delete-stored-history", async () => {
      await Promise.all(
        storageKeys.filter((key) => !missingKeySet.has(key)).map((key) => deleteHistoryValue(key)),
      );
    });

    if (missingKeys.length > 0) {
      await step.sleep("wait-for-threads", MEDIA_RETRY_WAIT);
      const retry = await step.run("attach-media-retry", async () => {
        const counts = { attached: 0 };
        let startIndex: number | null = 0;
        while (startIndex !== null) {
          const result = await attachMediaFrom(instanceId, missingKeys, startIndex);
          counts.attached += result.attached;
          startIndex = result.nextIndex;
        }
        // Segunda chance só: a conversa dessa mídia não veio no histórico.
        await Promise.all(missingKeys.map((key) => deleteHistoryValue(key)));
        return counts;
      });
      attachedMedia += retry.attached;
    }

    return { files: storageKeys.length, importedMessages, attachedMedia, missingMediaFiles: missingKeys.length };
  },
);
