import { base } from "@/app/middlewares/base";
import { requiredAuthMiddleware } from "@/app/middlewares/auth";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import prisma from "@/lib/prisma";
import { z } from "zod";
import { createForgeProposalRecord, updateForgeProposalRecord } from "@/features/forge/server/proposal-commands";

const proposalProductShape = z.object({
  id: z.string(),
  productId: z.string(),
  quantity: z.string(),
  unitValue: z.string(),
  discount: z.string().nullable(),
  description: z.string().nullable(),
  order: z.number(),
  product: z.object({
    id: z.string(),
    name: z.string(),
    unit: z.string(),
    imageUrl: z.string().nullable(),
  }),
});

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
          products: {
            include: {
              product: {
                select: { id: true, name: true, unit: true, imageUrl: true },
              },
            },
            orderBy: { order: "asc" },
          },
        },
        orderBy: { createdAt: "desc" },
      });
      return {
        proposals: proposals.map((p) => ({
          ...p,
          discount: p.discount?.toString() ?? null,
          products: p.products.map((pp) => ({
            ...pp,
            quantity: pp.quantity.toString(),
            unitValue: pp.unitValue.toString(),
            discount: pp.discount?.toString() ?? null,
          })),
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
            select: { id: true, name: true, email: true, phone: true, document: true },
          },
          responsible: { select: { id: true, name: true, email: true } },
          products: {
            include: {
              product: {
                select: { id: true, name: true, unit: true, imageUrl: true },
              },
            },
            orderBy: { order: "asc" },
          },
        },
      });
      if (!proposal) throw errors.NOT_FOUND;
      return {
        proposal: {
          ...proposal,
          discount: proposal.discount?.toString() ?? null,
          products: proposal.products.map((pp) => ({
            ...pp,
            quantity: pp.quantity.toString(),
            unitValue: pp.unitValue.toString(),
            discount: pp.discount?.toString() ?? null,
          })),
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
      products: z
        .array(
          z.object({
            productId: z.string(),
            quantity: z.string(),
            unitValue: z.string(),
            discount: z.string().optional(),
            description: z.string().optional(),
            order: z.number().default(0),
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
      const proposal = await prisma.forgeProposal.findUnique({
        where: { publicToken: input.token },
        include: {
          client: {
            select: { id: true, name: true, email: true, phone: true, document: true },
          },
          organization: { select: { id: true, name: true, logo: true } },
          products: {
            include: {
              product: {
                select: { id: true, name: true, unit: true, imageUrl: true },
              },
            },
            orderBy: { order: "asc" },
          },
        },
      });
      if (!proposal) throw errors.NOT_FOUND;
      return { proposal };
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
  .handler(async ({ input }) => {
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

      return { success: true };
    } catch (err) {
      console.error("[forge/proposals trackView]", err);
      return { success: false };
    }
  });
