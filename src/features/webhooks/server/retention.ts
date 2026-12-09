import "server-only";
import prisma from "@/lib/prisma";
import { STALE_PENDING_MS } from "@/modules/webhooks/domain/delivery-policy";

const LOST_RETRY_MS = 24 * 60 * 60 * 1000;

// Retenção das entregas do App Webhooks (spec 0176, RNF-4). Roda no cron diário de limpeza, sem cron próprio.

const DELIVERY_RETENTION_DAYS = 30;

export async function purgeOldWebhookDeliveries() {
  const cutoff = new Date(Date.now() - DELIVERY_RETENTION_DAYS * 24 * 60 * 60 * 1000);
  const { count } = await prisma.webhookDelivery.deleteMany({ where: { createdAt: { lt: cutoff } } });
  // Entrega gravada e nunca tentada: o servidor reiniciou com ela na fila do processo.
  const { count: interrupted } = await prisma.webhookDelivery.updateMany({
    where: { status: "PENDING", createdAt: { lt: new Date(Date.now() - STALE_PENDING_MS) } },
    data: { status: "FAILED", error: "Envio interrompido: o servidor reiniciou antes de enviar. Use Reenviar." },
  });
  // Nova tentativa que devia ter rodado há mais de 24 h e não rodou: a execução do Inngest se perdeu. A margem é
  // larga porque a fila do Inngest (concorrência por destino) atrasa tentativas de destino com muitas entregas.
  const { count: lostRetries } = await prisma.webhookDelivery.updateMany({
    where: { status: "RETRYING", nextRetryAt: { lt: new Date(Date.now() - LOST_RETRY_MS) } },
    data: { status: "FAILED", nextRetryAt: null, error: "Novas tentativas interrompidas. Use Reenviar." },
  });
  return { deleted: count, interrupted, lostRetries };
}
