import { requiredAuthMiddleware } from "@/app/middlewares/auth";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import { requireAppPermission } from "@/app/middlewares/app-permission";
import { base } from "@/app/middlewares/base";
import { catalogOrderItemSchema } from "@/features/nerp-catalog/schemas/order-payload";
import { isTeamApprovalFlowReady } from "@/features/nerp-catalog/lib/order-quote-actions";
import { resolveQuoteState } from "@/features/nerp-catalog/lib/order-quote";
import { canConfirmManualPayment } from "@/features/nerp-catalog/lib/manual-payment";
import { hasOpenTeamApprovals, isAwaitingDeliveryChange } from "@/features/nerp-catalog/lib/chat-order-actions";
import type { CatalogOrderStatus } from "@/generated/prisma/enums";
import { loadLeadForgeHistory } from "@/features/leads/server/lead-forge-history";
import prisma from "@/lib/prisma";
import z from "zod";

// Compras do lead: pedidos do Catálogo online + propostas pagas, aprovadas ou contratadas do
// Comercial, e o resumo das propostas aprovadas, em aberto e não aprovadas (spec 0162).

const PAID_CATALOG_ORDER_STATUSES: CatalogOrderStatus[] = [
  "PAID",
  "IN_LOGISTICS",
  "DELIVERED",
];

const catalogOrderItemsSchema = z.array(catalogOrderItemSchema);

export const listLeadProducts = base
  .use(requiredAuthMiddleware)
  .use(requireOrgMiddleware)
  .use(requireAppPermission("lead-produtos", "canView"))
  .route({
    method: "GET",
    path: "/leads/:leadId/products",
    summary: "List products/services purchased by a lead",
    tags: ["Leads"],
  })
  .input(z.object({ leadId: z.string() }))
  .handler(async ({ input, context, errors }) => {
    const lead = await prisma.lead.findFirst({
      where: {
        id: input.leadId,
        tracking: { organizationId: context.org.id },
      },
      select: { id: true },
    });
    if (!lead) throw errors.NOT_FOUND({ message: "Lead não encontrado" });

    const [catalogOrderRows, forgeHistory, isTeamApproval] = await Promise.all([
      prisma.catalogOrder.findMany({
        where: { leadId: lead.id, organizationId: context.org.id },
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          nerpSaleNumber: true,
          status: true,
          createdAt: true,
          paidAt: true,
          total: true,
          shipping: true,
          discount: true,
          items: true,
          quoteRequestedAt: true,
          quotedAt: true,
          quoteApprovedAt: true,
          internalApprovalStartedAt: true,
          internalApprovedAt: true,
          asaasPaymentId: true,
          pendingDeliveryChangeAt: true,
          postPaymentApprovedAt: true,
          _count: { select: { approvals: { where: { status: "PENDING" } } } },
        },
      }),
      loadLeadForgeHistory(context.org.id, lead.id),
      isTeamApprovalFlowReady(context.org.id).catch(() => false),
    ]);

    const catalogOrders = catalogOrderRows.map((order) => {
      const canSendQuote = order.status === "RECEIVED" || order.status === "NEGOTIATING";
      const parsedItems = catalogOrderItemsSchema.safeParse(order.items);
      return {
        id: order.id,
        saleNumber: order.nerpSaleNumber,
        status: order.status,
        isPaid: PAID_CATALOG_ORDER_STATUSES.includes(order.status),
        createdAt: order.createdAt.toISOString(),
        paidAt: order.paidAt?.toISOString() ?? null,
        total: order.total.toNumber(),
        shipping: order.shipping.toNumber(),
        discount: order.discount.toNumber(),
        quoteState: resolveQuoteState({ ...order, total: order.total.toNumber() }),
        canSendQuote,
        // Venda guiada (spec 0104): o botão diz "Enviar para aprovação" quando o valor passa pela equipe antes.
        isTeamApproval: canSendQuote && isTeamApproval,
        // Loja sem Asaas: cliente aprovou o valor e o pagamento chega por fora; a equipe confirma na aba Pedido.
        canConfirmPayment: canConfirmManualPayment(order),
        hasOpenApprovals: hasOpenTeamApprovals({ ...order, pendingApprovalCount: order._count.approvals }),
        isAwaitingDeliveryChange: isAwaitingDeliveryChange(order),
        items: parsedItems.success
          ? parsedItems.data.map((item) => ({
              name: item.name,
              quantity: item.quantity,
              unitPrice: item.unitPrice,
              referenceUnitPrice: item.referenceUnitPrice ?? null,
              referenceBoxPrice: item.referenceBoxPrice ?? null,
              packQty: item.packQty ?? null,
              total: item.total,
              imageUrl: item.imageUrl,
            }))
          : [],
      };
    });

    const forge = forgeHistory.purchases;

    const paidCatalogOrders = catalogOrders.filter((order) => order.isPaid);
    const purchaseDates = [
      ...paidCatalogOrders.map((order) => order.paidAt ?? order.createdAt),
      ...forge.map((proposal) => proposal.purchasedAt),
    ].sort();

    return {
      catalogOrders,
      forge,
      proposals: forgeHistory.proposals,
      proposalTotals: forgeHistory.proposalTotals,
      totals: {
        purchasesCount: paidCatalogOrders.length + forge.length,
        totalSpent:
          paidCatalogOrders.reduce((sum, order) => sum + order.total, 0) +
          forge.reduce((sum, proposal) => sum + proposal.total, 0),
        lastPurchaseAt: purchaseDates.at(-1) ?? null,
      },
    };
  });
