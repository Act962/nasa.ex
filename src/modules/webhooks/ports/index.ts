import type { WebhookEventType, WebhookSubject } from "../domain/event-catalog";
import type { WebhookEnvelope, WebhookSubjectSnapshot } from "../domain/webhook-event";

/**
 * Contratos do módulo `webhooks`. A aplicação só conhece estas interfaces; Prisma, HTTP e Inngest ficam nos
 * adaptadores de `infra/`, instanciados em `index.ts`.
 */

/** Um por assunto (lead, agendamento...). Monta o corpo completo; nulo = registro sumiu. */
export interface WebhookSubjectLoader {
  readonly subject: WebhookSubject;
  /** Leitura barata, só para achar os destinos antes de montar o corpo. */
  resolveScope(subjectId: string): Promise<{ organizationId: string; trackingId: string | null } | null>;
  load(subjectId: string): Promise<WebhookSubjectSnapshot | null>;
}

export interface SubscribedEndpoint {
  id: string;
}

export interface WebhookEndpointRepository {
  findSubscribers(params: { organizationId: string; type: WebhookEventType; trackingId: string | null }): Promise<SubscribedEndpoint[]>;
  resetFailures(endpointId: string): Promise<void>;
  /** Soma uma entrega perdida; devolve o total e se o destino seguia ativo. */
  incrementFailures(endpointId: string): Promise<{ consecutiveFailures: number; isActive: boolean } | null>;
  disable(endpointId: string, reason: string): Promise<void>;
}

export interface DeliveryForAttempt {
  id: string;
  eventType: string;
  payload: unknown;
  endpoint: { id: string; url: string; secret: string; isActive: boolean };
}

export interface AttemptRecord {
  isDelivered: boolean;
  responseStatus: number | null;
  responseBody: string | null;
  durationMs: number;
  error: string | null;
}

export interface WebhookDeliveryRepository {
  /** Cria uma entrega por destino; o mesmo evento no mesmo destino é ignorado (índice único). */
  createPending(params: { organizationId: string; envelope: WebhookEnvelope; endpointIds: string[] }): Promise<{ id: string; endpointId: string }[]>;
  /** Destinos que já receberam este evento desde `since` (deduplicação na virada da janela). */
  findEndpointsWithEvent(params: { eventId: string; endpointIds: string[]; since: Date }): Promise<string[]>;
  findForAttempt(deliveryId: string): Promise<DeliveryForAttempt | null>;
  isFinished(deliveryId: string): Promise<boolean>;
  recordAttempt(deliveryId: string, attempt: AttemptRecord): Promise<void>;
  markRetrying(deliveryId: string, nextRetryAt: Date): Promise<void>;
  setNextRetry(deliveryId: string, nextRetryAt: Date): Promise<void>;
  /** Devolve falso se a entrega já tinha sido entregue ou apagada. */
  markFailed(deliveryId: string): Promise<boolean>;
}

export interface TransportResult {
  isOk: boolean;
  status: number | null;
  body: string | null;
  error: string | null;
  durationMs: number;
}

/** Envia o POST assinado. Nunca lança: falha de rede vira `isOk: false`. */
export interface WebhookTransport {
  send(params: { url: string; secret: string; eventType: string; deliveryId: string; body: string }): Promise<TransportResult>;
}

export interface WebhookRetryScheduler {
  schedule(deliveryId: string, endpointId: string): Promise<void>;
}

/** Limita envios simultâneos por destino. `run` devolve falso quando a fila do destino está cheia. */
export interface DeliveryThrottle {
  run(endpointId: string, task: () => Promise<void>): boolean;
}

export interface EventIdFactory {
  fromSource(source: string): string;
}
