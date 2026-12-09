import { randomUUID } from "node:crypto";
import { base } from "@/app/middlewares/base";
import { requiredAuthMiddleware } from "@/app/middlewares/auth";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import prisma from "@/lib/prisma";
import { resolvePublicOrigin } from "@/lib/public-origin";
import { z } from "zod";
import { canSeeForgeCost } from "@/features/forge/server/cost-visibility";
import { updateForgeProposalRecord } from "@/features/forge/server/proposal-commands";
import { summarizeQuote, type ProductKind } from "@/features/forge/lib/quote-margin";
import { resolveOutboundProvider } from "@/features/tracking-chat/lib/providers/resolve-outbound-provider";
import { getCustomerWindow } from "@/features/tracking-chat/lib/customer-window";
import { persistOutboundMessage } from "@/features/tracking-chat-ai/lib/persist";
import { approveQuote, syncServiceOrderFromQuote } from "@/features/forge/server/approve-quote";

// Aba "O.S. e Orçamentos" do Forge (spec 0161): lista com custo e margem e "Enviar ao cliente".

const PAGE_SIZE = 50;

const summaryShape = z.object({
  cost: z.number(),
  price: z.number(),
  profit: z.number(),
  marginBps: z.number().nullable(),
  linesWithoutCost: z.number(),
});

export const listForgeQuotes = base
  .use(requiredAuthMiddleware)
  .use(requireOrgMiddleware)
  .route({ method: "GET", summary: "List quotes with cost and margin", tags: ["Forge"] })
  .input(z.object({ page: z.number().int().min(0).default(0), search: z.string().optional() }))
  .output(
    z.object({
      canSeeCost: z.boolean(),
      hasMore: z.boolean(),
      quotes: z.array(
        z.object({
          id: z.string(),
          number: z.number(),
          title: z.string(),
          status: z.string(),
          publicToken: z.string(),
          showItemPricesToClient: z.boolean(),
          createdAt: z.date(),
          executionDueDate: z.date().nullable(),
          /** Tarefa do Workspace que é a O.S. (spec 0162). */
          serviceOrder: z.object({ actionId: z.string(), workspaceId: z.string() }).nullable(),
          client: z.object({ id: z.string(), name: z.string(), phone: z.string().nullable() }).nullable(),
          itemCount: z.number(),
          price: z.number(),
          /** Nulo para quem não tem "Editar" no Forge (RF-11). */
          costSummary: summaryShape.nullable(),
        }),
      ),
    }),
  )
  .handler(async ({ input, context }) => {
    const canSeeCost = await canSeeForgeCost(context.org.id, context.user.id);
    const proposals = await prisma.forgeProposal.findMany({
      where: {
        organizationId: context.org.id,
        isTemplate: false,
        ...(input.search
          ? {
              OR: [
                { title: { contains: input.search, mode: "insensitive" } },
                { client: { name: { contains: input.search, mode: "insensitive" } } },
              ],
            }
          : {}),
      },
      orderBy: { createdAt: "desc" },
      skip: input.page * PAGE_SIZE,
      take: PAGE_SIZE + 1,
      select: {
        id: true,
        number: true,
        title: true,
        status: true,
        publicToken: true,
        showItemPricesToClient: true,
        createdAt: true,
        executionDueDate: true,
        serviceOrderAction: { select: { id: true, workspaceId: true } },
        discount: true,
        discountType: true,
        client: { select: { id: true, name: true, phone: true } },
        products: {
          select: { quantity: true, unitValue: true, discount: true, unitCost: true, product: { select: { kind: true } } },
        },
      },
    });

    const hasMore = proposals.length > PAGE_SIZE;
    return {
      canSeeCost,
      hasMore,
      quotes: proposals.slice(0, PAGE_SIZE).map((proposal) => {
        const summary = summarizeQuote(
          proposal.products.map((line) => ({
            kind: line.product.kind as ProductKind,
            quantity: Number(line.quantity),
            unitCost: line.unitCost == null ? null : Number(line.unitCost),
            unitPrice: Number(line.unitValue),
            discount: Number(line.discount ?? 0),
          })),
          proposal.discount && proposal.discountType
            ? { type: proposal.discountType, value: Number(proposal.discount) }
            : null,
        );
        return {
          id: proposal.id,
          number: proposal.number,
          title: proposal.title,
          status: proposal.status,
          publicToken: proposal.publicToken,
          showItemPricesToClient: proposal.showItemPricesToClient,
          createdAt: proposal.createdAt,
          executionDueDate: proposal.executionDueDate,
          serviceOrder: proposal.serviceOrderAction
            ? { actionId: proposal.serviceOrderAction.id, workspaceId: proposal.serviceOrderAction.workspaceId }
            : null,
          client: proposal.client,
          itemCount: proposal.products.length,
          price: summary.price,
          costSummary: canSeeCost
            ? {
                cost: summary.cost,
                price: summary.price,
                profit: summary.profit,
                marginBps: summary.marginBps,
                linesWithoutCost: summary.linesWithoutCost,
              }
            : null,
        };
      }),
    };
  });

const SENT_STATUSES = new Set(["ENVIADA", "VISUALIZADA", "APROVADA", "PAGA"]);

function toDigits(phone: string): string {
  return phone.replace(/\D/g, "");
}

/**
 * "Enviar proposta ao cliente" (RF-15): manda o link pela conversa do lead no Chat quando dá;
 * fora da janela de 24 h do número oficial, ou sem número conectado, devolve o link do WhatsApp
 * com a mensagem pronta para o usuário mandar do próprio celular (CB-12, regras da Meta).
 */
export const sendForgeQuoteToClient = base
  .use(requiredAuthMiddleware)
  .use(requireOrgMiddleware)
  .route({ method: "POST", summary: "Send a quote link to the client", tags: ["Forge"] })
  .input(z.object({ proposalId: z.string().min(1) }))
  .output(
    z.object({
      via: z.enum(["chat", "whatsapp-link"]),
      whatsappUrl: z.string().nullable(),
      reason: z.string().nullable(),
    }),
  )
  .handler(async ({ input, context, errors }) => {
    const proposal = await prisma.forgeProposal.findFirst({
      where: { id: input.proposalId, organizationId: context.org.id },
      select: {
        id: true,
        title: true,
        status: true,
        publicToken: true,
        client: { select: { id: true, name: true, phone: true } },
      },
    });
    if (!proposal) throw errors.NOT_FOUND({ message: "Orçamento não encontrado." });
    const phone = proposal.client?.phone ? toDigits(proposal.client.phone) : "";
    if (!proposal.client || phone.length < 10) {
      throw errors.BAD_REQUEST({ message: "Lead sem telefone. Use \"Copiar proposta\" e mande por onde preferir." });
    }

    const link = `${resolvePublicOrigin()}/proposta/${proposal.publicToken}`;
    const firstName = proposal.client.name.split(" ")[0];
    const text = `Olá, ${firstName}! Segue a proposta "${proposal.title}" da ${context.org.name}:\n${link}`;
    const whatsappUrl = `https://wa.me/${phone}?text=${encodeURIComponent(text)}`;

    let via: "chat" | "whatsapp-link" = "whatsapp-link";
    let reason: string | null = "no_conversation";
    const conversation = await prisma.conversation.findFirst({
      where: { leadId: proposal.client.id },
      select: { id: true, trackingId: true },
    });
    if (conversation) {
      const resolved = await resolveOutboundProvider(conversation.trackingId).catch(() => null);
      if (!resolved) {
        reason = "no_whatsapp_instance";
      } else {
        const customerWindow = await getCustomerWindow(conversation.id);
        if (resolved.providerId === "meta-cloud" && !customerWindow.withinWindow) {
          reason = "outside_24h_window";
        } else {
          try {
            const result = await resolved.provider.sendText({ kind: "text", to: phone, body: text });
            await persistOutboundMessage({
              conversationId: conversation.id,
              leadId: proposal.client.id,
              trackingId: conversation.trackingId,
              body: text,
              senderName: context.user.name,
              externalMessageId: result.externalMessageId ?? `forge-${randomUUID()}`,
              metadata: null,
            });
            via = "chat";
            reason = null;
          } catch (error) {
            console.error("[forge/quotes send]", error);
            reason = "send_failed";
          }
        }
      }
    }

    if (!SENT_STATUSES.has(proposal.status)) {
      await updateForgeProposalRecord({
        organizationId: context.org.id,
        userId: context.user.id,
        input: { id: proposal.id, status: "ENVIADA" },
        isLinkAlreadySentToLead: true,
      });
    }
    return { via, whatsappUrl: via === "chat" ? null : whatsappUrl, reason };
  });

const dateKeySchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

/** "Aprovado" (spec 0162): status Aprovada, O.S. no Workspace, conta a receber e lead ganho. */
export const approveForgeQuote = base
  .use(requiredAuthMiddleware)
  .use(requireOrgMiddleware)
  .route({ method: "POST", summary: "Approve a quote and create its service order", tags: ["Forge"] })
  .input(z.object({ proposalId: z.string().min(1), executionDueDate: dateKeySchema.optional() }))
  .output(
    z.object({
      actionId: z.string(),
      workspaceId: z.string(),
      isNew: z.boolean(),
      receivableEntryId: z.string().nullable(),
      warnings: z.array(z.string()),
    }),
  )
  .handler(async ({ input, context, errors }) => {
    if (!(await canSeeForgeCost(context.org.id, context.user.id))) {
      throw errors.FORBIDDEN({ message: "Só quem pode editar o Forge aprova orçamentos." });
    }
    return approveQuote({
      organizationId: context.org.id,
      actor: { id: context.user.id, name: context.user.name, email: context.user.email, image: context.user.image },
      proposalId: input.proposalId,
      executionDueDate: input.executionDueDate,
    });
  });

/** "Atualizar O.S. pelo orçamento" (spec 0162, RF-9). */
export const syncForgeServiceOrder = base
  .use(requiredAuthMiddleware)
  .use(requireOrgMiddleware)
  .route({ method: "POST", summary: "Update the service order from its quote", tags: ["Forge"] })
  .input(z.object({ proposalId: z.string().min(1) }))
  .output(z.object({ actionId: z.string(), workspaceId: z.string(), createdCount: z.number(), updatedCount: z.number() }))
  .handler(async ({ input, context, errors }) => {
    if (!(await canSeeForgeCost(context.org.id, context.user.id))) {
      throw errors.FORBIDDEN({ message: "Só quem pode editar o Forge atualiza a O.S." });
    }
    return syncServiceOrderFromQuote({ organizationId: context.org.id, proposalId: input.proposalId });
  });
