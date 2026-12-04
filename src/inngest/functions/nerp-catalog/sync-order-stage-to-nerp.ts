import { NonRetriableError } from "inngest";
import { inngest } from "@/inngest/client";
import prisma from "@/lib/prisma";
import { getNerpConfig } from "@/app/router/nerp/_helpers";
import { callNerpProcedure } from "@/http/nerp/_call";
import { CATALOG_ORDER_STAGE_EVENT, type CatalogOrderStageEvent } from "@/features/nerp-catalog/lib/nerp-stage-sync";

// Card do pedido mudou de coluna depois de pago (Separado → Em rota → Entregue)
// → a venda no NERP acompanha, e a TV da loja mostra a mesma etapa.
// Se a confirmação do pagamento ainda não chegou lá, o NERP recusa e o retry resolve.
export const syncCatalogOrderStageToNerp = inngest.createFunction(
  {
    id: "nerp-catalog-sync-order-stage",
    retries: 5,
    concurrency: { limit: 1, key: "event.data.orderId" },
  },
  { event: CATALOG_ORDER_STAGE_EVENT },
  async ({ event, step }) => {
    const { orderId, organizationId, stage, at } = event.data as CatalogOrderStageEvent;

    const order = await step.run("load-order", () =>
      prisma.catalogOrder.findUnique({ where: { id: orderId }, select: { nerpSaleId: true } }),
    );
    if (!order) throw new NonRetriableError("catalog_order_not_found");

    await step.run("update-stage-on-nerp", async () => {
      const { config } = await getNerpConfig(organizationId);
      await callNerpProcedure(config, "catalogOrder.updateStage", { saleId: order.nerpSaleId, stage, at });
    });
    return { ok: true, stage };
  },
);
