// PUT direto no R2 com progresso. XHR em vez de fetch porque fetch não informa o progresso do envio.

/** Depois do primeiro aviso de progresso, tanto tempo sem outro aviso = envio travado (rede móvel que "congela"). */
const STALL_TIMEOUT_MS = 120_000;
/**
 * Antes do primeiro aviso (pré-voo do CORS, conexão, ou navegador que só avisa no fim), o prazo cresce com o
 * tamanho: considera uma rede lenta de 32 KB/s, nunca menos que o prazo de travado.
 */
const SLOWEST_BYTES_PER_MS = 32;

export type StorageUploadFailure = "network" | "stalled" | "rejected" | "cancelled";

export class StorageUploadError extends Error {
  constructor(
    message: string,
    readonly reason: StorageUploadFailure,
    readonly httpStatus: number | null = null,
  ) {
    super(message);
    this.name = "StorageUploadError";
  }

  /** Vale tentar de novo: rede caiu, travou ou o R2 teve erro passageiro. 4xx (link vencido, recusa) e cancelado não. */
  get isRetryable(): boolean {
    if (this.reason === "cancelled") return false;
    return this.reason !== "rejected" || (this.httpStatus !== null && (this.httpStatus >= 500 || this.httpStatus === 429));
  }
}

export function putToStorage(params: {
  url: string;
  body: Blob;
  contentType?: string;
  onProgress?: (loadedBytes: number) => void;
  signal?: AbortSignal;
}): Promise<{ etag: string | null }> {
  return new Promise((resolve, reject) => {
    if (params.signal?.aborted) {
      reject(new StorageUploadError("Envio cancelado.", "cancelled"));
      return;
    }
    const request = new XMLHttpRequest();
    let stallTimer: ReturnType<typeof setTimeout> | undefined;
    const armStallTimer = (timeoutMs: number) => {
      clearTimeout(stallTimer);
      stallTimer = setTimeout(() => {
        request.abort();
        reject(new StorageUploadError("O envio ficou parado sem conexão.", "stalled"));
      }, timeoutMs);
    };
    const onAbortSignal = () => {
      clearTimeout(stallTimer);
      request.abort();
      reject(new StorageUploadError("Envio cancelado.", "cancelled"));
    };
    const finish = () => {
      clearTimeout(stallTimer);
      params.signal?.removeEventListener("abort", onAbortSignal);
    };

    request.open("PUT", params.url);
    if (params.contentType) request.setRequestHeader("Content-Type", params.contentType);
    request.upload.onprogress = (event) => {
      armStallTimer(STALL_TIMEOUT_MS);
      params.onProgress?.(event.loaded);
    };
    request.onload = () => {
      finish();
      if (request.status >= 200 && request.status < 300) {
        resolve({ etag: request.getResponseHeader("ETag")?.replace(/"/g, "") ?? null });
      } else {
        reject(new StorageUploadError(`O armazenamento recusou o envio (${request.status}).`, "rejected", request.status));
      }
    };
    request.onerror = () => {
      finish();
      reject(new StorageUploadError("Falha de conexão no envio.", "network"));
    };
    params.signal?.addEventListener("abort", onAbortSignal, { once: true });
    armStallTimer(Math.max(STALL_TIMEOUT_MS, params.body.size / SLOWEST_BYTES_PER_MS));
    request.send(params.body);
  });
}
