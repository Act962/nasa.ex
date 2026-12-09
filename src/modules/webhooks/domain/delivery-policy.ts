/** Regras de entrega (spec 0176, RF-5 a RF-7 e D-6). Puras: o tempo entra por parâmetro. */

/** Momentos das novas tentativas depois da primeira falha (RF-6). */
export const WEBHOOK_RETRY_DELAYS = ["1m", "5m", "30m", "2h", "6h", "24h"] as const;
export type WebhookRetryDelay = (typeof WEBHOOK_RETRY_DELAYS)[number];

export const RETRY_DELAY_MS: Record<WebhookRetryDelay, number> = {
  "1m": 60_000,
  "5m": 5 * 60_000,
  "30m": 30 * 60_000,
  "2h": 2 * 3_600_000,
  "6h": 6 * 3_600_000,
  "24h": 24 * 3_600_000,
};

/** Entregas seguidas que esgotaram as tentativas antes de desligar o destino (RF-7). */
export const WEBHOOK_MAX_CONSECUTIVE_FAILURES = 20;

/** Duas emissões do mesmo fato dentro desta janela viram uma entrega só (D-6). */
export const DEDUPE_WINDOW_MS = 10_000;

/** Fato com data mais antiga que isso é retroativo (backfill), não acontecimento novo (D-8). */
export const BACKFILL_THRESHOLD_MS = 60 * 60 * 1000;

/**
 * Envios simultâneos para um mesmo destino feitos direto pelo servidor. Acima disso a entrega espera na fila
 * do processo; com a fila cheia, vai para as novas tentativas (Inngest), que também respeitam um teto por
 * destino. É o que impede uma ação em massa (mover 500 leads) de derrubar o n8n de alguém.
 */
export const INLINE_CONCURRENCY_PER_ENDPOINT = 4;
export const INLINE_QUEUE_LIMIT_PER_ENDPOINT = 100;

/** Entrega criada e nunca tentada (servidor reiniciou no meio): depois disso, a limpeza marca como falha. */
export const STALE_PENDING_MS = 60 * 60 * 1000;

/** Chave estável do fato: o mesmo fato emitido duas vezes na janela gera o mesmo id de evento. */
export function buildIdempotencySource(params: {
  type: string;
  subjectId: string;
  discriminator?: string | null;
  nowMs: number;
}): string {
  const windowStart = Math.floor(params.nowMs / DEDUPE_WINDOW_MS);
  return `${params.type}|${params.subjectId}|${params.discriminator ?? ""}|${windowStart}`;
}

export function isBackfill(occurredAt: Date | undefined, nowMs: number): boolean {
  return Boolean(occurredAt && nowMs - occurredAt.getTime() > BACKFILL_THRESHOLD_MS);
}

export function shouldDisableEndpoint(consecutiveFailures: number): boolean {
  return consecutiveFailures >= WEBHOOK_MAX_CONSECUTIVE_FAILURES;
}

export function disabledReasonText(now: Date): string {
  const day = now.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
  return `Desligado sozinho em ${day}: ${WEBHOOK_MAX_CONSECUTIVE_FAILURES} entregas seguidas falharam depois de todas as tentativas.`;
}
