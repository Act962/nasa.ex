import { inngest } from "@/inngest/client";
import { COEXISTENCE_HISTORY_EVENT } from "@/features/tracking-chat/lib/coexistence/handle-coexistence-events";
import {
  claimHistoryFiles,
  deleteHistoryValue,
  discardPendingHistory,
  extractHistoryThreads,
  hasPendingHistory,
  importHistoryThreads,
  loadHistoryInstance,
  loadHistoryValue,
  quarantineHistoryFiles,
  releaseHistoryFiles,
} from "@/features/tracking-chat/lib/coexistence/import-history";

/** Conversas por passo: uns 10 s por passo (3 consultas por conversa), longe do tempo limite. */
const THREADS_PER_STEP = 200;
/** Arquivos reservados por execução e passos de importação por execução: o Inngest corta a execução perto de 1.000 passos. */
const MAX_FILES_PER_RUN = 200;
const MAX_IMPORT_STEPS_PER_RUN = 200;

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
 * (um por pedaço de conversas); arquivos não são importados (o webhook nem guarda os avisos de mídia). O `debounce`
 * por número junta a rajada numa execução. A execução reserva até 200 arquivos (move para a pasta dela, então outra
 * execução do mesmo número não os lê de novo), importa no máximo 200 passos e devolve o que sobrou à fila, avisando
 * a próxima execução. Assim nenhuma execução cresce com o tamanho do histórico.
 */
export const coexistenceHistoryImport = inngest.createFunction(
  {
    id: "whatsapp-coexistence-history-import",
    retries: 3,
    // Espera a rajada parar por 2 min; com avisos sem parar, roda no máximo a cada 15 min com o que já chegou.
    debounce: { key: "event.data.instanceId", period: "2m", timeout: "15m" },
    concurrency: { limit: 1, key: "event.data.instanceId" },
    // Falhou em todas as tentativas: os arquivos desta execução saem da fila, para não travarem o resto do número.
    onFailure: async ({ event, error }) => {
      const { instanceId } = event.data.event.data as CoexistenceHistoryEventData;
      const quarantinedFiles = await quarantineHistoryFiles(instanceId, event.data.run_id);
      console.error("[coexistence] history_run_failed", {
        instanceId,
        runId: event.data.run_id,
        quarantinedFiles,
        error: error.message,
      });
      await inngest.send({ name: COEXISTENCE_HISTORY_EVENT, data: { instanceId } });
    },
  },
  { event: COEXISTENCE_HISTORY_EVENT },
  async ({ event, step, runId }) => {
    const { instanceId } = event.data as CoexistenceHistoryEventData;

    const storageKeys = await step.run("claim-stored-history", async () => {
      if (!(await loadActiveInstance(instanceId))) {
        await discardPendingHistory(instanceId);
        return [];
      }
      return claimHistoryFiles(instanceId, runId, MAX_FILES_PER_RUN);
    });
    if (storageKeys.length === 0) return { files: 0, importedMessages: 0 };

    let importedMessages = 0;
    let threadCursor: ThreadCursor | null = { fileIndex: 0, threadOffset: 0 };
    for (let iteration = 0; threadCursor && iteration < MAX_IMPORT_STEPS_PER_RUN; iteration += 1) {
      const cursor: ThreadCursor = threadCursor;
      const result = await step.run(`import-threads-${iteration}`, () =>
        importThreadsFrom(instanceId, storageKeys, cursor),
      );
      importedMessages += result.importedMessages;
      threadCursor = result.next;
    }

    // Parou no limite de passos: o arquivo do cursor volta inteiro para a fila (regravar é idempotente pelo wamid).
    const finishedFileCount = threadCursor ? threadCursor.fileIndex : storageKeys.length;
    const hasMore = await step.run("finish-stored-history", async () => {
      await Promise.all(storageKeys.slice(0, finishedFileCount).map((key) => deleteHistoryValue(key)));
      await releaseHistoryFiles(instanceId, storageKeys.slice(finishedFileCount));
      return hasPendingHistory(instanceId);
    });
    if (hasMore) await step.sendEvent("continue-history-import", { name: COEXISTENCE_HISTORY_EVENT, data: { instanceId } });

    return { files: finishedFileCount, importedMessages, hasMore };
  },
);
