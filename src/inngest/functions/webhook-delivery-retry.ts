// Novas tentativas de uma entrega do App Webhooks (spec 0176, RF-6 e seção 7). Só existe execução quando a
// primeira tentativa, feita direto no servidor, falhou: destino saudável não gasta nada no Inngest.

import { inngest } from "@/inngest/client";
import { WEBHOOK_RETRY_DELAYS } from "@/modules/webhooks/domain/delivery-policy";
import { WEBHOOK_RETRY_EVENT, webhookDeliveries, type WebhookRetryEventData } from "@/modules/webhooks";

export const webhookDeliveryRetry = inngest.createFunction(
  {
    id: "webhook-delivery-retry",
    retries: 0,
    // Um destino fora do ar com muitos eventos não pode ocupar todas as execuções da conta.
    concurrency: { key: "event.data.endpointId", limit: 5 },
  },
  { event: WEBHOOK_RETRY_EVENT },
  async ({ event, step }) => {
    const { deliveryId, endpointId } = event.data as WebhookRetryEventData;

    for (const [index, delay] of WEBHOOK_RETRY_DELAYS.entries()) {
      await step.sleep(`wait-${index + 1}`, delay);
      // Erro inesperado (banco fora) vira tentativa falha: com `retries: 0`, lançar encerraria a execução sem o give-up.
      const result = await step.run(`attempt-${index + 1}`, () =>
        webhookDeliveries.retry(deliveryId, index).catch(() => ({ isDelivered: false, shouldStop: false })),
      );
      if (result.isDelivered) return { delivered: true, attempts: index + 2 };
      if (result.shouldStop) break;
    }

    await step.run("give-up", () => webhookDeliveries.giveUp(deliveryId, endpointId));
    return { delivered: false };
  },
);
