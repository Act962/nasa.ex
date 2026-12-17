import { inngest } from "@/inngest/client";
import { COEXISTENCE_HISTORY_EVENT } from "@/features/tracking-chat/lib/coexistence/handle-coexistence-events";
import {
  attachHistoryMedia,
  deleteHistoryValue,
  extractHistoryMediaMessages,
  extractHistoryThreads,
  importHistoryThreads,
  loadHistoryInstance,
  loadHistoryValue,
} from "@/features/tracking-chat/lib/coexistence/import-history";

/** Conversas por passo: cada passo relê o arquivo do R2, então o tamanho do evento e do passo fica pequeno. */
const THREADS_PER_STEP = 50;
/** Espera para a conversa de uma mídia ser importada, quando o aviso da mídia chega antes. */
const MEDIA_RETRY_WAIT = "15m";

interface CoexistenceHistoryEventData {
  instanceId: string;
  storageKey: string;
}

/**
 * Importa um aviso de histórico da coexistência guardado no R2 (spec 0182, D-3). Só por evento, sem cron:
 * de 1 a 20 execuções por número conectado, uma vez na vida do número. Um por número de cada vez, para dois
 * pedaços do mesmo histórico não criarem o mesmo lead ao mesmo tempo.
 */
export const coexistenceHistoryImport = inngest.createFunction(
  {
    id: "whatsapp-coexistence-history-import",
    retries: 3,
    concurrency: { limit: 1, key: "event.data.instanceId" },
    // Falhou nas tentativas: o arquivo com as conversas não fica guardado sem prazo.
    onFailure: async ({ event }) => {
      const { storageKey } = event.data.event.data as CoexistenceHistoryEventData;
      await deleteHistoryValue(storageKey).catch((error: unknown) =>
        console.error("[coexistence] delete_history_after_failure_failed", { storageKey, error }),
      );
    },
  },
  { event: COEXISTENCE_HISTORY_EVENT },
  async ({ event, step }) => {
    const { instanceId, storageKey } = event.data as CoexistenceHistoryEventData;

    const plan = await step.run("plan", async () => {
      const instance = await loadHistoryInstance(instanceId);
      const value = await loadHistoryValue(storageKey);
      if (!instance || !value) return { threadCount: 0, mediaCount: 0, isSkipped: true };
      // Cliente desconectou pelo app antes do fim da sincronização: o resto é descartado (CB-7).
      if (instance.status === "DISCONNECTED") return { threadCount: 0, mediaCount: 0, isSkipped: true };
      return {
        threadCount: extractHistoryThreads(value).length,
        mediaCount: extractHistoryMediaMessages(value).length,
        isSkipped: false,
      };
    });

    let importedMessages = 0;
    for (let start = 0; start < plan.threadCount; start += THREADS_PER_STEP) {
      const counts = await step.run(`import-threads-${start}`, async () => {
        const instance = await loadHistoryInstance(instanceId);
        // Desconectado no meio da importação: os lotes seguintes param (CB-7).
        if (!instance || instance.status === "DISCONNECTED") {
          return { importedMessages: 0, createdOrMatchedConversations: 0, skippedThreads: 0 };
        }
        const value = await loadHistoryValue(storageKey);
        if (!value) return { importedMessages: 0, createdOrMatchedConversations: 0, skippedThreads: 0 };
        const threads = extractHistoryThreads(value).slice(start, start + THREADS_PER_STEP);
        return importHistoryThreads(instance, threads);
      });
      importedMessages += counts.importedMessages;
    }

    const attachMedia = async () => {
      const instance = await loadHistoryInstance(instanceId);
      if (!instance || instance.status === "DISCONNECTED") return { attached: 0, missing: 0 };
      const value = await loadHistoryValue(storageKey);
      if (!value) return { attached: 0, missing: 0 };
      return attachHistoryMedia(instance, extractHistoryMediaMessages(value));
    };
    let mediaCounts = plan.mediaCount > 0 ? await step.run("attach-media", attachMedia) : { attached: 0, missing: 0 };
    if (mediaCounts.missing > 0) {
      await step.sleep("wait-for-threads", MEDIA_RETRY_WAIT);
      const retryCounts = await step.run("attach-media-retry", attachMedia);
      mediaCounts = { attached: mediaCounts.attached + retryCounts.attached, missing: retryCounts.missing };
    }
    const attachedMedia = mediaCounts.attached;

    await step.run("delete-stored-history", () => deleteHistoryValue(storageKey));

    return { isSkipped: plan.isSkipped, threadCount: plan.threadCount, importedMessages, attachedMedia };
  },
);
