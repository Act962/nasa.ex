import "server-only";
import { createConsoleLogger, systemClock } from "@/modules/shared/infra";
import { attemptDelivery, attemptRetry, giveUpDelivery, type DeliveryDeps } from "./application/deliver";
import { dispatchPreparedEvent, prepareWebhookEvent, publishWebhookEvent, type PublishDeps } from "./application/publish-event";
import { INLINE_CONCURRENCY_PER_ENDPOINT, INLINE_QUEUE_LIMIT_PER_ENDPOINT } from "./domain/delivery-policy";
import type { WebhookEventInput } from "./domain/webhook-event";
import { InngestRetryScheduler } from "./infra/inngest-retry-scheduler";
import { KeyedThrottle } from "./infra/keyed-throttle";
import { toLeadWebhookEvent, type LeadJourneySignal } from "./infra/lead-journey-source";
import { PrismaDeliveryRepository } from "./infra/prisma-delivery-repository";
import { PrismaEndpointRepository } from "./infra/prisma-endpoint-repository";
import { sha256EventIds } from "./infra/sha256-event-id";
import { SignedHttpTransport } from "./infra/signed-http-transport";
import { AppointmentSubjectLoader } from "./infra/subjects/appointment";
import { ContractSubjectLoader } from "./infra/subjects/contract";
import { FormSubjectLoader } from "./infra/subjects/form";
import { FormResponseSubjectLoader } from "./infra/subjects/form-response";
import { LeadSubjectLoader } from "./infra/subjects/lead";
import { ProposalSubjectLoader } from "./infra/subjects/proposal";

/**
 * Composition root do módulo `webhooks` (spec 0176). Único arquivo que instancia adaptador.
 *
 * Para uma funcionalidade avisar os destinos: `emitWebhookEvent({ type, subjectId, change? })` depois de
 * gravar, fora de transação. Assunto novo (ex.: tarefa do Workspace) = um loader em `infra/subjects/` + a
 * linha dele em `subjects` abaixo + os eventos no catálogo.
 */

const logger = createConsoleLogger("webhooks");

const deliveryDeps: DeliveryDeps = {
  deliveries: new PrismaDeliveryRepository(),
  endpoints: new PrismaEndpointRepository(),
  transport: new SignedHttpTransport(),
  retryScheduler: new InngestRetryScheduler(),
  clock: systemClock,
  logger,
};

const globalForWebhooks = globalThis as unknown as { __webhookThrottle?: KeyedThrottle };
const throttle = (globalForWebhooks.__webhookThrottle ??= new KeyedThrottle(INLINE_CONCURRENCY_PER_ENDPOINT, INLINE_QUEUE_LIMIT_PER_ENDPOINT, logger));

const publishDeps: PublishDeps = {
  ...deliveryDeps,
  eventIds: sha256EventIds,
  throttle,
  subjects: {
    lead: new LeadSubjectLoader(),
    appointment: new AppointmentSubjectLoader(),
    proposal: new ProposalSubjectLoader(),
    contract: new ContractSubjectLoader(),
    form_response: new FormResponseSubjectLoader(),
    form: new FormSubjectLoader(),
  },
};

/**
 * Avisa os destinos de um fato. Não espera nem lança: a ação do usuário não pode atrasar nem cair por causa
 * de um sistema de fora (spec 0176, RNF-1). Chamar depois do commit, nunca dentro de `$transaction`.
 */
export function emitWebhookEvent(event: WebhookEventInput): void {
  void publishWebhookEvent(publishDeps, event).catch((error: unknown) => {
    logger.error("emissão falhou", { type: event.type, subjectId: event.subjectId, error: error instanceof Error ? error.message : String(error) });
  });
}

/**
 * Para exclusão: monta o corpo enquanto o registro existe e só grava e envia em `send()`, chamado depois de a
 * exclusão dar certo. Nunca lança.
 */
export async function prepareWebhookEventForDelete(event: WebhookEventInput): Promise<{ send: () => void }> {
  const logFailure = (error: unknown) =>
    logger.error("emissão de exclusão falhou", { type: event.type, subjectId: event.subjectId, error: error instanceof Error ? error.message : String(error) });
  const prepared = await prepareWebhookEvent(publishDeps, event).catch((error: unknown) => {
    logFailure(error);
    return null;
  });
  return {
    send: () => {
      if (prepared) void dispatchPreparedEvent(publishDeps, prepared).catch(logFailure);
    },
  };
}

/** Chamado por `trackLeadEvent` depois de gravar a Jornada. */
export function emitLeadJourneyWebhooks(signal: LeadJourneySignal): void {
  const event = toLeadWebhookEvent(signal);
  if (event) emitWebhookEvent(event);
}

export const webhookDeliveries = {
  attempt: (deliveryId: string) => attemptDelivery(deliveryDeps, deliveryId),
  retry: (deliveryId: string, retryIndex: number) => attemptRetry(deliveryDeps, deliveryId, retryIndex),
  giveUp: (deliveryId: string, endpointId: string) => giveUpDelivery(deliveryDeps, deliveryId, endpointId),
};

export { generateWebhookSecret, isWebhookSignatureValid } from "./infra/signed-http-transport";
export { WEBHOOK_SIGNATURE_HEADER } from "./domain/event-catalog";
export { WEBHOOK_RETRY_EVENT, type WebhookRetryEventData } from "./infra/inngest-retry-scheduler";
export type { WebhookEventInput, WebhookEnvelope } from "./domain/webhook-event";
