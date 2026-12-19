import { inngest } from "@/inngest/client";
import { COEXISTENCE_HISTORY_EVENT } from "@/features/tracking-chat/lib/coexistence/handle-coexistence-events";
import {
  deleteHistoryValue,
  extractHistoryThreads,
  importHistoryThreads,
  listHistoryStorageKeys,
  loadHistoryInstance,
  loadHistoryValue,
} from "@/features/tracking-chat/lib/coexistence/import-history";

/** Conversas por passo: o passo fica curto mesmo com aviso grande. */
const THREADS_PER_STEP = 50;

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

/**
 * Importa o histórico da coexistência guardado no R2 (spec 0182, D-3). A Meta manda o histórico em muitos avisos
 * (um por pedaço de conversas); arquivos não são importados (o webhook nem guarda os avisos de mídia). O `debounce` por número junta essa rajada numa execução só, que lê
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
    if (storageKeys.length === 0) return { files: 0, importedMessages: 0 };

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

    await step.run("delete-stored-history", async () => {
      await Promise.all(storageKeys.map((key) => deleteHistoryValue(key)));
    });

    return { files: storageKeys.length, importedMessages };
  },
);
