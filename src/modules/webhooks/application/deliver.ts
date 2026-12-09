import type { Clock, Logger } from "@/modules/shared/ports";
import { disabledReasonText, RETRY_DELAY_MS, shouldDisableEndpoint, WEBHOOK_RETRY_DELAYS } from "../domain/delivery-policy";
import type {
  WebhookDeliveryRepository,
  WebhookEndpointRepository,
  WebhookRetryScheduler,
  WebhookTransport,
} from "../ports";

export interface DeliveryDeps {
  deliveries: WebhookDeliveryRepository;
  endpoints: WebhookEndpointRepository;
  transport: WebhookTransport;
  retryScheduler: WebhookRetryScheduler;
  clock: Clock;
  logger: Logger;
}

export interface DeliveryAttemptResult {
  isDelivered: boolean;
  /** Não tentar mais: já entregue, apagada ou destino desligado. */
  shouldStop: boolean;
}

/** Envia uma vez e grava o resultado. Nunca lança: falha vira status na entrega. */
export async function attemptDelivery(deps: DeliveryDeps, deliveryId: string): Promise<DeliveryAttemptResult> {
  const delivery = await deps.deliveries.findForAttempt(deliveryId);
  if (!delivery) return { isDelivered: false, shouldStop: true };

  const result = await deps.transport.send({
    url: delivery.endpoint.url,
    secret: delivery.endpoint.secret,
    eventType: delivery.eventType,
    deliveryId: delivery.id,
    body: JSON.stringify(delivery.payload),
  });

  await deps.deliveries.recordAttempt(delivery.id, {
    isDelivered: result.isOk,
    responseStatus: result.status,
    responseBody: result.body,
    durationMs: result.durationMs,
    error: result.isOk ? null : (result.error ?? "Falha no envio"),
  });
  if (result.isOk) {
    await deps.endpoints.resetFailures(delivery.endpoint.id);
    return { isDelivered: true, shouldStop: true };
  }
  return { isDelivered: false, shouldStop: !delivery.endpoint.isActive };
}

/** Primeira tentativa: sucesso encerra; falha agenda as próximas (só aqui o Inngest entra, spec 0176 D-2). */
export async function deliverNow(deps: DeliveryDeps, delivery: { id: string; endpointId: string }): Promise<void> {
  const result = await attemptDelivery(deps, delivery.id);
  if (result.isDelivered) return;
  if (result.shouldStop) {
    await deps.deliveries.markFailed(delivery.id);
    return;
  }
  await deferToRetries(deps, delivery);
}

/** Vai direto para as novas tentativas, sem tentar agora (fila do destino cheia ou primeira falha). */
export async function deferToRetries(deps: DeliveryDeps, delivery: { id: string; endpointId: string }): Promise<void> {
  const nextRetryAt = new Date(deps.clock.now().getTime() + RETRY_DELAY_MS[WEBHOOK_RETRY_DELAYS[0]]);
  try {
    await deps.retryScheduler.schedule(delivery.id, delivery.endpointId);
  } catch (error) {
    // Sem novas tentativas agendadas, "tentando de novo" ficaria para sempre: vira falha, reenviável na tela.
    deps.logger.error("agendar novas tentativas falhou", { deliveryId: delivery.id, error: error instanceof Error ? error.message : String(error) });
    await deps.deliveries.markFailed(delivery.id);
    return;
  }
  await deps.deliveries.markRetrying(delivery.id, nextRetryAt);
}

/** Uma das novas tentativas, chamada pelo Inngest. `retryIndex` é o índice do atraso que acabou de passar. */
export async function attemptRetry(deps: DeliveryDeps, deliveryId: string, retryIndex: number): Promise<DeliveryAttemptResult> {
  // Reenviada à mão com sucesso, ou apagada com o destino, enquanto dormia.
  if (await deps.deliveries.isFinished(deliveryId)) return { isDelivered: true, shouldStop: true };
  const attempt = await attemptDelivery(deps, deliveryId);
  const nextDelay = WEBHOOK_RETRY_DELAYS[retryIndex + 1];
  if (!attempt.isDelivered && !attempt.shouldStop && nextDelay) {
    await deps.deliveries.setNextRetry(deliveryId, new Date(deps.clock.now().getTime() + RETRY_DELAY_MS[nextDelay]));
  }
  return attempt;
}

/** Esgotou as tentativas: marca a entrega e, depois de muitas seguidas, desliga o destino (RF-7). */
export async function giveUpDelivery(deps: DeliveryDeps, deliveryId: string, endpointId: string): Promise<void> {
  const wasPending = await deps.deliveries.markFailed(deliveryId);
  if (!wasPending) return;
  // Só conta em destino ligado: desligar à mão encerra as tentativas em curso sem que isso seja falha do destino.
  const endpoint = await deps.endpoints.incrementFailures(endpointId);
  if (endpoint && shouldDisableEndpoint(endpoint.consecutiveFailures)) {
    await deps.endpoints.disable(endpointId, disabledReasonText(deps.clock.now()));
    deps.logger.warn("destino desligado por falhas seguidas", { endpointId });
  }
}
