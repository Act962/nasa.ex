import { base } from "@/app/middlewares/base";
import { requiredAuthMiddleware } from "@/app/middlewares/auth";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import prisma from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { z } from "zod";
import { createForgeProposalRecord, updateForgeProposalRecord } from "@/features/forge/server/proposal-commands";
import { applyProposalEvent } from "@/features/forge/server/proposal-event-rules";
import { canSeeForgeCost, toMoneyStringOrNull } from "@/features/forge/server/cost-visibility";
import { CLIENT_PROPOSAL_LINES_SELECT, toClientProposalLines } from "@/features/forge/server/client-proposal-lines";
import { PRODUCT_KINDS } from "@/features/forge/lib/quote-margin";

const proposalProductShape = z.object({
  id: z.string(),
  productId: z.string(),
  quantity: z.string(),
  unitValue: z.string(),
  discount: z.string().nullable(),
  description: z.string().nullable(),
  order: z.number(),
  /** Nulo para quem não tem "Editar" no Forge (spec 0161, RF-11). */
  unitCost: z.string().nullable(),
  dueDate: z.date().nullable(),
  product: z.object({
    id: z.string(),
    name: z.string(),
    unit: z.string(),
    imageUrl: z.string().nullable(),
    kind: z.enum(PRODUCT_KINDS),
  }),
});

type StoredLine = {
  quantity: { toString(): string };
  unitValue: { toString(): string };
  discount: { toString(): string } | null;
  unitCost: { toString(): string } | null;
};

function toLineOutput<TLine extends StoredLine>(line: TLine, canSeeCost: boolean) {
  return {
    ...line,
    quantity: line.quantity.toString(),
    unitValue: line.unitValue.toString(),
    discount: line.discount?.toString() ?? null,
    unitCost: canSeeCost ? toMoneyStringOrNull(line.unitCost) : null,
  };
}

const proposalShape = z.object({
  id: z.string(),
  organizationId: z.string(),
  title: z.string(),
  number: z.number(),
  status: z.string(),
  clientId: z.string().nullable(),
  responsibleId: z.string(),
  participants: z.array(z.string()),
  validUntil: z.date().nullable(),
  description: z.string().nullable(),
  discount: z.string().nullable(),
  discountType: z.string().nullable(),
  paymentLink: z.string().nullable(),
  paymentGateway: z.string().nullable(),
  publicToken: z.string(),
  headerConfig: z.any(),
  contractTemplateId: z.string().nullable(),
  contractMonths: z.number().nullable(),
  isTemplate: z.boolean(),
  templateMarkedByModerator: z.boolean(),
  showItemPricesToClient: z.boolean(),
  executionDueDate: z.date().nullable(),
  serviceOrderActionId: z.string().nullable(),
  serviceOrderAction: z.object({ id: z.string(), workspaceId: z.string() }).nullable(),
  createdById: z.string(),
  createdAt: z.date(),
  updatedAt: z.date(),
  client: z
    .object({
      id: z.string(),
      name: z.string(),
      email: z.string().nullable(),
      phone: z.string().nullable(),
      document: z.string().nullable(),
      profile: z.string().nullable().optional(),
      tracking: z.object({ name: z.string() }).optional(),
      status: z.object({ name: z.string() }).optional(),
    })
    .nullable(),
  responsible: z.object({
    id: z.string(),
    name: z.string(),
    email: z.string(),
  }),
  products: z.array(proposalProductShape),
});

export const listForgeProposals = base
  .use(requiredAuthMiddleware)
  .use(requireOrgMiddleware)
  .route({ method: "GET", summary: "List forge proposals", tags: ["Forge"] })
  .input(
    z.object({
      status: z.string().optional(),
      responsibleId: z.string().optional(),
      // Filtro por lead/cliente — usado no painel mesclado "Propostas e
      // Orçamentos" do chat pra mostrar só as propostas deste lead na
      // aba Histórico.
      clientId: z.string().optional(),
    }),
  )
  .output(z.object({ proposals: z.array(proposalShape) }))
  .handler(async ({ input, context, errors }) => {
    try {
      const proposals = await prisma.forgeProposal.findMany({
        where: {
          organizationId: context.org.id,
          ...(input.status ? { status: input.status as never } : {}),
          ...(input.responsibleId
            ? { responsibleId: input.responsibleId }
            : {}),
          ...(input.clientId ? { clientId: input.clientId } : {}),
        },
        include: {
          client: {
            select: { id: true, name: true, email: true, phone: true, document: true },
          },
          responsible: { select: { id: true, name: true, email: true } },
          serviceOrderAction: { select: { id: true, workspaceId: true } },
          products: {
            include: {
              product: {
                select: { id: true, name: true, unit: true, imageUrl: true, kind: true },
              },
            },
            orderBy: { order: "asc" },
          },
        },
        orderBy: { createdAt: "desc" },
      });
      const canSeeCost = await canSeeForgeCost(context.org.id, context.user.id);
      return {
        proposals: proposals.map((proposal) => ({
          ...proposal,
          discount: proposal.discount?.toString() ?? null,
          products: proposal.products.map((line) => toLineOutput(line, canSeeCost)),
        })),
      };
    } catch {
      throw errors.INTERNAL_SERVER_ERROR;
    }
  });

export const getForgeProposal = base
  .use(requiredAuthMiddleware)
  .use(requireOrgMiddleware)
  .route({ method: "GET", summary: "Get forge proposal", tags: ["Forge"] })
  .input(z.object({ id: z.string() }))
  .output(z.object({ proposal: proposalShape }))
  .handler(async ({ input, context, errors }) => {
    try {
      const proposal = await prisma.forgeProposal.findFirst({
        where: { id: input.id, organizationId: context.org.id },
        include: {
          client: {
            select: {
              id: true,
              name: true,
              email: true,
              phone: true,
              document: true,
              profile: true,
              tracking: { select: { name: true } },
              status: { select: { name: true } },
            },
          },
          responsible: { select: { id: true, name: true, email: true } },
          serviceOrderAction: { select: { id: true, workspaceId: true } },
          products: {
            include: {
              product: {
                select: { id: true, name: true, unit: true, imageUrl: true, kind: true },
              },
            },
            orderBy: { order: "asc" },
          },
        },
      });
      if (!proposal) throw errors.NOT_FOUND;
      const canSeeCost = await canSeeForgeCost(context.org.id, context.user.id);
      return {
        proposal: {
          ...proposal,
          discount: proposal.discount?.toString() ?? null,
          products: proposal.products.map((line) => toLineOutput(line, canSeeCost)),
        },
      };
    } catch {
      throw errors.INTERNAL_SERVER_ERROR;
    }
  });

export const createForgeProposal = base
  .use(requiredAuthMiddleware)
  .use(requireOrgMiddleware)
  .route({ method: "POST", summary: "Create forge proposal", tags: ["Forge"] })
  .input(
    z.object({
      title: z.string(),
      clientId: z.string().optional(),
      responsibleId: z.string(),
      participants: z.array(z.string()).default([]),
      validUntil: z.string().optional(),
      description: z.string().optional(),
      discount: z.string().optional(),
      discountType: z.enum(["PERCENTUAL", "FIXO"]).optional(),
      paymentLink: z.string().optional(),
      paymentGateway: z.string().optional(),
      headerConfig: z.record(z.string(), z.unknown()).optional(),
      showItemPricesToClient: z.boolean().optional(),
      executionDueDate: z.string().nullable().optional(),
      contractTemplateId: z.string().nullable().optional(),
      contractMonths: z.number().int().min(1).max(120).nullable().optional(),
      products: z
        .array(
          z.object({
            productId: z.string(),
            quantity: z.string(),
            unitValue: z.string(),
            discount: z.string().optional(),
            description: z.string().optional(),
            order: z.number().default(0),
            unitCost: z.string().nullable().optional(),
            dueDate: z.string().nullable().optional(),
          }),
        )
        .default([]),
    }),
  )
  .output(
    z.object({ proposal: z.object({ id: z.string(), number: z.number() }) }),
  )
  .handler(async ({ input, context, errors }) => {
    try {
      const proposal = await createForgeProposalRecord({ organizationId: context.org.id, userId: context.user.id, input });
      return { proposal };
    } catch (err) {
      if (err && typeof err === "object" && "code" in err) throw err;
      console.error("[forge/proposals create]", err);
      throw errors.INTERNAL_SERVER_ERROR;
    }
  });

export const updateForgeProposal = base
  .use(requiredAuthMiddleware)
  .use(requireOrgMiddleware)
  .route({ method: "PATCH", summary: "Update forge proposal", tags: ["Forge"] })
  .input(
    z.object({
      id: z.string(),
      title: z.string().optional(),
      clientId: z.string().nullable().optional(),
      responsibleId: z.string().optional(),
      participants: z.array(z.string()).optional(),
      validUntil: z.string().nullable().optional(),
      description: z.string().nullable().optional(),
      discount: z.string().nullable().optional(),
      discountType: z.enum(["PERCENTUAL", "FIXO"]).nullable().optional(),
      paymentLink: z.string().nullable().optional(),
      paymentGateway: z.string().nullable().optional(),
      headerConfig: z.record(z.string(), z.unknown()).optional(),
      contractTemplateId: z.string().nullable().optional(),
      contractMonths: z.number().int().min(1).max(120).nullable().optional(),
      status: z.string().optional(),
      showItemPricesToClient: z.boolean().optional(),
      executionDueDate: z.string().nullable().optional(),
      products: z
        .array(
          z.object({
            productId: z.string(),
            quantity: z.string(),
            unitValue: z.string(),
            discount: z.string().optional(),
            description: z.string().optional(),
            order: z.number().default(0),
            unitCost: z.string().nullable().optional(),
            dueDate: z.string().nullable().optional(),
          }),
        )
        .optional(),
    }),
  )
  .output(z.object({ ok: z.boolean() }))
  .handler(async ({ input, context, errors }) => {
    try {
      await updateForgeProposalRecord({ organizationId: context.org.id, userId: context.user.id, input });
      return { ok: true };
    } catch (err) {
      if (err && typeof err === "object" && "code" in err) throw err;
      console.error("[forge/proposals update]", err);
      throw errors.INTERNAL_SERVER_ERROR;
    }
  });

// Número que o próximo orçamento vai receber (mesma regra do create): só para exibir no "Novo orçamento".
export const getNextForgeProposalNumber = base
  .use(requiredAuthMiddleware)
  .use(requireOrgMiddleware)
  .route({ method: "GET", summary: "Next forge proposal number", tags: ["Forge"] })
  .output(z.object({ number: z.number() }))
  .handler(async ({ context }) => {
    const last = await prisma.forgeProposal.findFirst({
      where: { organizationId: context.org.id },
      orderBy: { number: "desc" },
      select: { number: true },
    });
    return { number: (last?.number ?? 0) + 1 };
  });

export const deleteForgeProposal = base
  .use(requiredAuthMiddleware)
  .use(requireOrgMiddleware)
  .route({
    method: "DELETE",
    summary: "Delete forge proposal",
    tags: ["Forge"],
  })
  .input(z.object({ id: z.string() }))
  .output(z.object({ ok: z.boolean() }))
  .handler(async ({ input, context, errors }) => {
    try {
      await prisma.forgeProposal.delete({
        where: { id: input.id, organizationId: context.org.id },
      });
      return { ok: true };
    } catch {
      throw errors.INTERNAL_SERVER_ERROR;
    }
  });

// Public route — no auth
export const getForgeProposalPublic = base
  .route({
    method: "GET",
    summary: "Get public forge proposal",
    tags: ["Forge"],
  })
  .input(z.object({ token: z.string() }))
  .output(z.object({ proposal: z.any() }))
  .handler(async ({ input, errors }) => {
    try {
      // Seleção explícita: custo e margem nunca saem para o cliente (spec 0161, RF-10, CA-7).
      const proposal = await prisma.forgeProposal.findUnique({
        where: { publicToken: input.token },
        select: {
          id: true,
          title: true,
          number: true,
          status: true,
          validUntil: true,
          description: true,
          discount: true,
          discountType: true,
          paymentLink: true,
          headerConfig: true,
          showItemPricesToClient: true,
          createdAt: true,
          client: {
            select: { id: true, name: true, email: true, phone: true, document: true },
          },
          organization: { select: { id: true, name: true, logo: true } },
          products: CLIENT_PROPOSAL_LINES_SELECT,
        },
      });
      if (!proposal) throw errors.NOT_FOUND;
      const { products, showItemPricesToClient, ...publicFields } = proposal;
      return {
        proposal: {
          ...publicFields,
          discount: publicFields.discount?.toString() ?? null,
          products: toClientProposalLines({ title: proposal.title, showItemPricesToClient, products }),
        },
      };
    } catch {
      throw errors.NOT_FOUND;
    }
  });

export const trackProposalView = base
  .route({
    method: "POST",
    summary: "Track proposal view and award points",
    tags: ["Forge"],
  })
  .input(z.object({ token: z.string() }))
  .output(z.object({ success: z.boolean() }))
  .handler(async ({ input, context }) => {
    try {
      const proposal = await prisma.forgeProposal.findUnique({
        where: { publicToken: input.token },
        select: { id: true, responsibleId: true, organizationId: true },
      });

      if (!proposal) return { success: false };

      // Award points to the responsible user
      // Importing awardPoints from space-point/utils
      const { awardPoints } = await import("../space-point/utils");
      await awardPoints(
        proposal.responsibleId,
        proposal.organizationId,
        "proposal_viewed",
      );

      // Abertura de alguém da equipe logado não é o cliente abrindo (spec 0175, D-4).
      const viewerSession = await auth.api.getSession({ headers: context.headers }).catch(() => null);
      const isTeamViewer = viewerSession?.user
        ? (await prisma.member.count({ where: { organizationId: proposal.organizationId, userId: viewerSession.user.id } })) > 0
        : false;
      if (isTeamViewer) return { success: true };

      // Só a primeira abertura conta (spec 0175, D-4): o `where` com data vazia deixa uma requisição só ganhar.
      const firstView = await prisma.forgeProposal.updateMany({
        where: { id: proposal.id, firstViewedAt: null },
        data: { firstViewedAt: new Date() },
      });
      if (firstView.count === 1) {
        await applyProposalEvent({ proposalId: proposal.id, event: "VIEWED" });
      }

      return { success: true };
    } catch (err) {
      console.error("[forge/proposals trackView]", err);
      return { success: false };
    }
  });
