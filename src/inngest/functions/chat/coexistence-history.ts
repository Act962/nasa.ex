import { inngest } from "@/inngest/client";
import { COEXISTENCE_HISTORY_EVENT } from "@/features/tracking-chat/lib/coexistence/handle-coexistence-events";
import {
  claimHistoryFiles,
  deleteHistoryValue,
  discardPendingHistory,
  extractHistoryThreads,
  handleFailedRunFiles,
  hasPendingHistory,
  importHistoryThreads,
  loadHistoryInstance,
  loadHistoryValue,
  releaseHistoryFiles,
  trimHistoryToWindow,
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
async function importThreadsFrom(instanceId: string, storageKeys: string[], windowNowMs: number, cursor: ThreadCursor) {
  const instance = await loadActiveInstance(instanceId);
  if (!instance) return { importedMessages: 0, next: null };
  let importedMessages = 0;
  let budget = THREADS_PER_STEP;
  let { fileIndex, threadOffset } = cursor;
  while (fileIndex < storageKeys.length && budget > 0) {
    const value = await loadHistoryValue(storageKeys[fileIndex]);
    // Arquivos guardados antes do corte no webhook (deploy no meio de uma sincronização) também respeitam a janela.
    // O instante vem do passo de reserva, para o corte ser o mesmo em todos os passos e o cursor não pular conversa.
    const windowed = value ? trimHistoryToWindow(value, windowNowMs) : null;
    const threads = windowed ? extractHistoryThreads(windowed) : [];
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
    // Falhou em todas as tentativas: os arquivos voltam uma vez para a fila; na segunda falha, vão para a quarentena.
    onFailure: async ({ event, error }) => {
      const { instanceId } = event.data.event.data as CoexistenceHistoryEventData;
      const { requeuedFiles, quarantinedFiles } = await handleFailedRunFiles(instanceId, event.data.run_id);
      console.error("[coexistence] history_run_failed", {
        instanceId,
        runId: event.data.run_id,
        requeuedFiles,
        quarantinedFiles,
        error: error.message,
      });
      // Só avisa a próxima execução se tirou algo desta: falha antes da reserva (ex.: banco fora) não pode virar
      // um ciclo de execuções falhando sem parar.
      if (requeuedFiles + quarantinedFiles > 0) {
        await inngest.send({ name: COEXISTENCE_HISTORY_EVENT, data: { instanceId } });
      }
    },
  },
  { event: COEXISTENCE_HISTORY_EVENT },
  async ({ event, step, runId }) => {
    const { instanceId } = event.data as CoexistenceHistoryEventData;

    const { storageKeys, windowNowMs } = await step.run("claim-stored-history", async () => {
      const claimedAtMs = Date.now();
      if (!(await loadActiveInstance(instanceId))) {
        await discardPendingHistory(instanceId);
        return { storageKeys: [] as string[], windowNowMs: claimedAtMs };
      }
      return { storageKeys: await claimHistoryFiles(instanceId, runId, MAX_FILES_PER_RUN), windowNowMs: claimedAtMs };
    });
    if (storageKeys.length === 0) return { files: 0, importedMessages: 0 };

    let importedMessages = 0;
    let threadCursor: ThreadCursor | null = { fileIndex: 0, threadOffset: 0 };
    for (let iteration = 0; threadCursor && iteration < MAX_IMPORT_STEPS_PER_RUN; iteration += 1) {
      const cursor: ThreadCursor = threadCursor;
      const result = await step.run(`import-threads-${iteration}`, () =>
        importThreadsFrom(instanceId, storageKeys, windowNowMs, cursor),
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
