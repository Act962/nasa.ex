import { buildIdempotencySource, isBackfill } from "../domain/delivery-policy";
import { subjectOfEvent, type WebhookSubject } from "../domain/event-catalog";
import type { WebhookEnvelope, WebhookEventInput } from "../domain/webhook-event";
import type { DeliveryThrottle, EventIdFactory, WebhookSubjectLoader } from "../ports";
import { deferToRetries, deliverNow, type DeliveryDeps } from "./deliver";

export interface PublishDeps extends DeliveryDeps {
  subjects: Record<WebhookSubject, WebhookSubjectLoader>;
  eventIds: EventIdFactory;
  throttle: DeliveryThrottle;
}

/**
 * Publica um fato para os destinos que o ouvem. Ordem pensada para custar quase nada quando ninguém ouve:
 * escopo barato → destinos → só então o corpo completo e o `change`.
 */
export async function publishWebhookEvent(deps: PublishDeps, event: WebhookEventInput): Promise<void> {
  const nowMs = deps.clock.now().getTime();
  if (isBackfill(event.occurredAt, nowMs)) return;

  const loader = deps.subjects[subjectOfEvent(event.type)];
  const scope = await loader.resolveScope(event.subjectId);
  if (!scope) return;

  const endpoints = await deps.endpoints.findSubscribers({ organizationId: scope.organizationId, type: event.type, trackingId: scope.trackingId });
  if (endpoints.length === 0) return;

  const [snapshot, change] = await Promise.all([
    loader.load(event.subjectId),
    typeof event.change === "function" ? event.change() : Promise.resolve(event.change ?? null),
  ]);
  if (!snapshot) return;

  const envelope: WebhookEnvelope = {
    id: deps.eventIds.fromSource(
      buildIdempotencySource({ type: event.type, subjectId: event.subjectId, discriminator: event.discriminator, nowMs }),
    ),
    type: event.type,
    createdAt: new Date(nowMs).toISOString(),
    organization: snapshot.organization,
    data: {
      ...snapshot.data,
      ...(change ? { change } : {}),
      actorUserId: event.actorUserId ?? null,
    },
  };

  const created = await deps.deliveries.createPending({
    organizationId: scope.organizationId,
    envelope,
    endpointIds: endpoints.map((endpoint) => endpoint.id),
  });

  for (const delivery of created) {
    const isQueued = deps.throttle.run(delivery.endpointId, () => deliverNow(deps, delivery));
    if (!isQueued) await deferToRetries(deps, delivery);
  }
}
