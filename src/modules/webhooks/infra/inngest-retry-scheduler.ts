import "server-only";
import { inngest } from "@/inngest/client";
import type { WebhookRetryScheduler } from "../ports";

export const WEBHOOK_RETRY_EVENT = "webhooks/delivery.retry";

export interface WebhookRetryEventData {
  deliveryId: string;
  endpointId: string;
}

export class InngestRetryScheduler implements WebhookRetryScheduler {
  async schedule(deliveryId: string, endpointId: string): Promise<void> {
    const retryEventData: WebhookRetryEventData = { deliveryId, endpointId };
    await inngest.send({ name: WEBHOOK_RETRY_EVENT, data: retryEventData });
  }
}
