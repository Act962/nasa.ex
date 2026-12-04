import posthog from "posthog-js";
import { StorageUploadError, putToStorage } from "./put-to-storage";
import { holdScreenAwake } from "./screen-wake-lock";

// Envio de arquivos do Nbox no navegador (specs 0148 e 0149): pede o link ao servidor, sobe direto no R2
// (em partes acima de 100 MB) e fecha no servidor. Quem chama diz como pedir e fechar (equipe ou link de envio).
// Rede móvel cai e trava: cada PUT tenta de novo com espera crescente, e a tela fica ligada durante o envio.

const PART_CONCURRENCY = 3;
const RETRY_DELAYS_MS = [1_000, 3_000, 8_000];

const NETWORK_FAILURE_MESSAGE =
  "A conexão caiu durante o envio. Confira a internet e tente de novo. No celular, deixe a tela ligada até terminar.";

export interface NboxUploadProgress {
  fileName: string;
  fileIndex: number;
  fileCount: number;
  loadedBytes: number;
  totalBytes: number;
}

export interface NboxUploadSummary {
  uploadedCount: number;
  failures: Array<{ fileName: string; message: string }>;
}

export const contentTypeOf = (file: File) => file.type || "application/octet-stream";

const wait = (delayMs: number) => new Promise((resolve) => setTimeout(resolve, delayMs));

async function putWithRetry(params: Parameters<typeof putToStorage>[0], onRetry: () => void) {
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await putToStorage(params);
    } catch (error) {
      const canRetry = error instanceof StorageUploadError && error.isRetryable && attempt < RETRY_DELAYS_MS.length;
      if (!canRetry || params.signal?.aborted) throw error;
      onRetry();
      await wait(RETRY_DELAYS_MS[attempt]);
    }
  }
}

async function uploadParts(params: {
  file: File;
  partSize: number;
  partUploadUrls: string[];
  onProgress: (loadedBytes: number) => void;
}): Promise<Array<{ partNumber: number; etag: string }>> {
  const loadedByPart = new Map<number, number>();
  // Uma parte que falhou de vez cancela as outras (XHR e novas tentativas): no celular, seguir subindo só gasta dados,
  // e progresso que chegasse depois do fim reabriria a barra de envio.
  const cancelParts = new AbortController();
  const reportProgress = () => {
    if (cancelParts.signal.aborted) return;
    params.onProgress([...loadedByPart.values()].reduce((total, loaded) => total + loaded, 0));
  };
  const parts: Array<{ partNumber: number; etag: string }> = [];
  let nextPartIndex = 0;

  async function uploadNextPart(): Promise<void> {
    while (!cancelParts.signal.aborted && nextPartIndex < params.partUploadUrls.length) {
      const partIndex = nextPartIndex++;
      const partNumber = partIndex + 1;
      const chunk = params.file.slice(partIndex * params.partSize, (partIndex + 1) * params.partSize);
      const { etag } = await putWithRetry(
        {
          url: params.partUploadUrls[partIndex],
          body: chunk,
          signal: cancelParts.signal,
          onProgress: (loaded) => {
            loadedByPart.set(partNumber, loaded);
            reportProgress();
          },
        },
        () => {
          loadedByPart.set(partNumber, 0);
          reportProgress();
        },
      );
      if (!etag) throw new Error("O armazenamento não devolveu a confirmação da parte (CORS sem ETag).");
      parts.push({ partNumber, etag });
    }
  }

  const uploadNextPartUntilFailure = () =>
    uploadNextPart().catch((error: unknown) => {
      cancelParts.abort();
      throw error;
    });
  await Promise.all(
    Array.from({ length: Math.min(PART_CONCURRENCY, params.partUploadUrls.length) }, uploadNextPartUntilFailure),
  );
  return parts;
}

type UploadTicket =
  | { mode: "single"; key: string; uploadUrl: string }
  | { mode: "multipart"; key: string; multipartUploadId: string; partSize: number; partUploadUrls: string[] };

export interface UploadFileEndpoints {
  start: (file: { fileName: string; contentType: string; sizeBytes: number }) => Promise<UploadTicket>;
  complete: (upload: {
    key: string;
    fileName: string;
    contentType: string;
    multipartUploadId?: string;
    parts?: Array<{ partNumber: number; etag: string }>;
  }) => Promise<unknown>;
}

type UploadStage = "start" | "storage" | "complete";

/** Sem consentimento de análise o PostHog não envia nada. Sem nome do arquivo: só o que ajuda a achar a causa. */
function reportUploadFailure(file: File, stage: UploadStage, error: unknown) {
  try {
    posthog.capture("nbox_upload_failed", {
      stage,
      // Erro comum na etapa do armazenamento só sai da falta do ETag (CORS do bucket), não do servidor.
      reason: error instanceof StorageUploadError ? error.reason : stage === "storage" ? "missing_etag" : "server",
      httpStatus: error instanceof StorageUploadError ? error.httpStatus : null,
      message: error instanceof Error ? error.message.slice(0, 200) : null,
      sizeBytes: file.size,
      contentType: contentTypeOf(file),
      userAgent: navigator.userAgent,
    });
  } catch {
    // Relato é best-effort: nunca atrapalha o envio.
  }
}

const toFailureMessage = (error: unknown) =>
  error instanceof StorageUploadError && error.reason !== "rejected"
    ? NETWORK_FAILURE_MESSAGE
    : error instanceof Error
      ? error.message
      : "Erro no envio.";

export async function uploadNboxFiles(
  files: File[],
  endpoints: UploadFileEndpoints,
  onProgress: (progress: NboxUploadProgress) => void,
): Promise<NboxUploadSummary> {
  const summary: NboxUploadSummary = { uploadedCount: 0, failures: [] };
  const releaseScreen = holdScreenAwake();
  try {
    for (const [fileIndex, file] of files.entries()) {
      const reportProgress = (loadedBytes: number) =>
        onProgress({ fileName: file.name, fileIndex, fileCount: files.length, loadedBytes, totalBytes: file.size });
      reportProgress(0);
      if (file.size === 0) {
        summary.failures.push({
          fileName: file.name,
          message: "Arquivo vazio. Se ele está no iCloud ou em outra nuvem, baixe no aparelho e tente de novo.",
        });
        continue;
      }
      let stage: UploadStage = "start";
      try {
        const contentType = contentTypeOf(file);
        const ticket = await endpoints.start({ fileName: file.name, contentType, sizeBytes: file.size });
        stage = "storage";
        const restartProgress = () => reportProgress(0);
        if (ticket.mode === "single") {
          await putWithRetry({ url: ticket.uploadUrl, body: file, contentType, onProgress: reportProgress }, restartProgress);
          stage = "complete";
          await endpoints.complete({ key: ticket.key, fileName: file.name, contentType });
        } else {
          const parts = await uploadParts({
            file,
            partSize: ticket.partSize,
            partUploadUrls: ticket.partUploadUrls,
            onProgress: reportProgress,
          });
          stage = "complete";
          await endpoints.complete({
            key: ticket.key,
            fileName: file.name,
            contentType,
            multipartUploadId: ticket.multipartUploadId,
            parts,
          });
        }
        summary.uploadedCount += 1;
      } catch (error) {
        reportUploadFailure(file, stage, error);
        summary.failures.push({ fileName: file.name, message: toFailureMessage(error) });
      }
    }
  } finally {
    releaseScreen();
  }
  return summary;
}
