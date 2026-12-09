import { buildIdempotencySource, DEDUPE_WINDOW_MS, isBackfill } from "../domain/delivery-policy";
import { subjectOfEvent, type WebhookSubject } from "../domain/event-catalog";
import type { WebhookEnvelope, WebhookEventInput } from "../domain/webhook-event";
import type { DeliveryThrottle, EventIdFactory, WebhookSubjectLoader } from "../ports";
import { deferToRetries, deliverNow, type DeliveryDeps } from "./deliver";

export interface PublishDeps extends DeliveryDeps {
  subjects: Record<WebhookSubject, WebhookSubjectLoader>;
  eventIds: EventIdFactory;
  throttle: DeliveryThrottle;
}

/** Corpo pronto e destinos que ainda não receberam o fato; nada gravado ainda. */
export interface PreparedWebhookEvent {
  organizationId: string;
  envelope: WebhookEnvelope;
  endpointIds: string[];
}

/**
 * Monta o corpo para os destinos que ouvem o fato, sem gravar nada. Ordem pensada para custar quase nada quando
 * ninguém ouve: escopo barato → destinos → só então o corpo completo e o `change`.
 */
export async function prepareWebhookEvent(deps: PublishDeps, event: WebhookEventInput): Promise<PreparedWebhookEvent | null> {
  const nowMs = deps.clock.now().getTime();
  if (isBackfill(event.occurredAt, nowMs)) return null;

  const loader = deps.subjects[subjectOfEvent(event.type)];
  const scope = await loader.resolveScope(event.subjectId);
  if (!scope) return null;

  const endpoints = await deps.endpoints.findSubscribers({ organizationId: scope.organizationId, type: event.type, trackingId: scope.trackingId });
  if (endpoints.length === 0) return null;

  const [snapshot, change] = await Promise.all([
    loader.load(event.subjectId),
    typeof event.change === "function" ? event.change() : Promise.resolve(event.change ?? null),
  ]);
  if (!snapshot) return null;

  const eventIdAt = (atMs: number) =>
    deps.eventIds.fromSource(buildIdempotencySource({ type: event.type, subjectId: event.subjectId, discriminator: event.discriminator, nowMs: atMs }));
  // A janela é fixa: o mesmo fato emitido logo antes da virada tem o id da janela anterior.
  const alreadyDelivered = new Set(
    await deps.deliveries.findEndpointsWithEvent({
      eventId: eventIdAt(nowMs - DEDUPE_WINDOW_MS),
      endpointIds: endpoints.map((endpoint) => endpoint.id),
      since: new Date(nowMs - DEDUPE_WINDOW_MS),
    }),
  );
  const freshEndpoints = endpoints.filter((endpoint) => !alreadyDelivered.has(endpoint.id));
  if (freshEndpoints.length === 0) return null;

  const envelope: WebhookEnvelope = {
    id: eventIdAt(nowMs),
    type: event.type,
    createdAt: new Date(nowMs).toISOString(),
    organization: snapshot.organization,
    data: {
      ...snapshot.data,
      ...(change ? { change } : {}),
      actorUserId: event.actorUserId ?? null,
    },
  };

  return { organizationId: scope.organizationId, envelope, endpointIds: freshEndpoints.map((endpoint) => endpoint.id) };
}

/** Grava as entregas do corpo pronto e começa a enviar. */
export async function dispatchPreparedEvent(deps: PublishDeps, prepared: PreparedWebhookEvent): Promise<void> {
  const created = await deps.deliveries.createPending(prepared);

  for (const delivery of created) {
    const isQueued = deps.throttle.run(delivery.endpointId, () => deliverNow(deps, delivery));
    if (!isQueued) await deferToRetries(deps, delivery);
  }
}

/** Publica um fato para os destinos que o ouvem. */
export async function publishWebhookEvent(deps: PublishDeps, event: WebhookEventInput): Promise<void> {
  const prepared = await prepareWebhookEvent(deps, event);
  if (prepared) await dispatchPreparedEvent(deps, prepared);
}
