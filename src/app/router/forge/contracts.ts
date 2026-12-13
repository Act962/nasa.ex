import { base } from "@/app/middlewares/base";
import { requiredAuthMiddleware } from "@/app/middlewares/auth";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import prisma from "@/lib/prisma";
import { z } from "zod";
import { createForgeContractRecord, updateForgeContractRecord } from "@/features/forge/server/contract-commands";

const clientDataShape = z
  .object({
    name: z.string().optional().nullable(),
    document: z.string().optional().nullable(),
    email: z.string().optional().nullable(),
    phone: z.string().optional().nullable(),
    address: z.string().optional().nullable(),
    contactName: z.string().optional().nullable(),
  })
  .nullable()
  .optional();

const contractShape = z.object({
  id: z.string(),
  organizationId: z.string(),
  proposalId: z.string().nullable(),
  leadId: z.string().nullable(),
  number: z.number(),
  startDate: z.date(),
  endDate: z.date(),
  value: z.string(),
  status: z.string(),
  templateId: z.string().nullable(),
  content: z.string().nullable(),
  signers: z.any(),
  clientData: z.any().nullable(),
  isTemplate: z.boolean(),
  templateMarkedByModerator: z.boolean(),
  createdById: z.string(),
  createdAt: z.date(),
  updatedAt: z.date(),
  whatsappGroupName: z.string().nullable(),
  whatsappGroupInviteLink: z.string().nullable(),
  whatsappGroupStatus: z.enum(["CREATED", "FAILED"]).nullable(),
  whatsappGroupError: z.string().nullable(),
  isClientInWhatsappGroup: z.boolean().nullable(),
  proposal: z.object({ id: z.string(), title: z.string(), number: z.number() }).nullable(),
  template: z.object({ id: z.string(), name: z.string() }).nullable(),
  lead: z
    .object({
      id: z.string(),
      name: z.string(),
      phone: z.string().nullable(),
      profile: z.string().nullable(),
      tracking: z.object({ name: z.string() }),
      status: z.object({ name: z.string() }),
    })
    .nullable(),
});

export const listForgeContracts = base
  .use(requiredAuthMiddleware)
  .use(requireOrgMiddleware)
  .route({ method: "GET", summary: "List forge contracts", tags: ["Forge"] })
  .input(z.object({ status: z.string().optional() }))
  .output(z.object({ contracts: z.array(contractShape) }))
  .handler(async ({ input, context, errors }) => {
    try {
      const contracts = await prisma.forgeContract.findMany({
        where: {
          organizationId: context.org.id,
          ...(input.status ? { status: input.status as never } : {}),
        },
        include: {
          proposal: { select: { id: true, title: true, number: true } },
          template: { select: { id: true, name: true } },
          lead: {
            select: {
              id: true,
              name: true,
              phone: true,
              profile: true,
              tracking: { select: { name: true } },
              status: { select: { name: true } },
            },
          },
        },
        orderBy: { createdAt: "desc" },
      });
      return { contracts: contracts.map((c) => ({ ...c, value: c.value.toString() })) };
    } catch {
      throw errors.INTERNAL_SERVER_ERROR;
    }
  });

export const createForgeContract = base
  .use(requiredAuthMiddleware)
  .use(requireOrgMiddleware)
  .route({ method: "POST", summary: "Create forge contract", tags: ["Forge"] })
  .input(
    z.object({
      proposalId: z.string().optional(),
      leadId: z.string().nullable().optional(),
      startDate: z.string(),
      endDate: z.string(),
      value: z.string(),
      templateId: z.string().optional(),
      content: z.string().optional(),
      signers: z.array(z.object({
        name: z.string().min(1, "Nome do assinante obrigatório"),
        email: z.string().email("E-mail do assinante inválido"),
        whatsapp: z.string().optional(),
      })).min(1, "Adicione ao menos 1 assinante"),
      clientData: clientDataShape,
    }),
  )
  .output(z.object({ contract: z.object({ id: z.string(), number: z.number() }) }))
  .handler(async ({ input, context, errors }) => {
    try {
      const contract = await createForgeContractRecord({ organizationId: context.org.id, userId: context.user.id, input });
      return { contract };
    } catch (err) {
      if (err && typeof err === "object" && "code" in err) throw err;
      console.error("[forge/contracts create]", err);
      throw errors.INTERNAL_SERVER_ERROR;
    }
  });

export const updateForgeContract = base
  .use(requiredAuthMiddleware)
  .use(requireOrgMiddleware)
  .route({ method: "PATCH", summary: "Update forge contract", tags: ["Forge"] })
  .input(
    z.object({
      id: z.string(),
      leadId: z.string().nullable().optional(),
      startDate: z.string().optional(),
      endDate: z.string().optional(),
      value: z.string().optional(),
      status: z.string().optional(),
      templateId: z.string().nullable().optional(),
      content: z.string().nullable().optional(),
      signers: z
        .array(
          z.object({
            name: z.string().min(1, "Nome do assinante obrigatório"),
            email: z.string().email("E-mail do assinante inválido"),
            whatsapp: z.string().optional(),
            token: z.string().optional(),
            signed_at: z.string().nullable().optional(),
            sign_method: z.string().optional(),
          }),
        )
        .optional(),
      clientData: clientDataShape,
    }),
  )
  .output(z.object({ ok: z.boolean() }))
  .handler(async ({ input, context, errors }) => {
    try {
      await updateForgeContractRecord({ organizationId: context.org.id, actorId: context.user.id, input });
      return { ok: true };
    } catch (err) {
      if (err && typeof err === "object" && "code" in err) throw err;
      console.error("[forge/contracts update]", err);
      throw errors.INTERNAL_SERVER_ERROR;
    }
  });

export const deleteForgeContract = base
  .use(requiredAuthMiddleware)
  .use(requireOrgMiddleware)
  .route({ method: "DELETE", summary: "Delete forge contract", tags: ["Forge"] })
  .input(z.object({ id: z.string() }))
  .output(z.object({ ok: z.boolean() }))
  .handler(async ({ input, context, errors }) => {
    try {
      await prisma.forgeContract.delete({
        where: { id: input.id, organizationId: context.org.id },
      });
      return { ok: true };
    } catch {
      throw errors.INTERNAL_SERVER_ERROR;
    }
  });
