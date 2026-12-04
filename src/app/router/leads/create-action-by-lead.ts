import { requiredAuthMiddleware } from "@/app/middlewares/auth";
import { base } from "@/app/middlewares/base";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import { LeadAction, TypeAction } from "@/generated/prisma/enums";
import prisma from "@/lib/prisma";
import z from "zod";
import { recordLeadHistory } from "./utils/history";
import {
  NO_COLUMN_MESSAGE,
  NO_WORKSPACE_MESSAGE,
  resolveLeadWorkspaceTarget,
} from "@/features/leads/server/resolve-lead-workspace";

export const createActionByLead = base
  .use(requiredAuthMiddleware)
  .use(requireOrgMiddleware)
  .route({
    method: "POST",
    summary: "Create an action attached to a lead",
    tags: ["Leads"],
  })
  .input(
    z.object({
      leadId: z.string(),
      title: z.string().min(3, "Título deve ter pelo menos 3 caracteres"),
      description: z.string().optional(),
      type: z.enum(TypeAction).default(TypeAction.TASK),
      startDate: z.date().optional(),
      endDate: z.date().optional(),
      responsibles: z.array(z.string()).default([]),
      // Ausentes = primeiro workspace conectado ao tracking do lead e sua
      // primeira coluna. `Action.workspaceId` é obrigatório no schema, então
      // toda action nasce dentro de um quadro.
      workspaceId: z.string().optional(),
      columnId: z.string().optional(),
    }),
  )
  .handler(async ({ input, errors, context }) => {
    const lead = await prisma.lead.findFirst({
      where: {
        id: input.leadId,
        tracking: {
          organizationId: context.org.id,
          participants: { some: { userId: context.user.id } },
        },
      },
      select: { id: true, name: true, trackingId: true },
    });

    if (!lead) {
      throw errors.NOT_FOUND({
        message: "Lead não encontrado ou sem acesso",
      });
    }

    const target = await resolveLeadWorkspaceTarget({
      organizationId: context.org.id,
      trackingId: lead.trackingId,
      workspaceId: input.workspaceId,
      columnId: input.columnId,
    });
    if (!target.isResolved) {
      throw errors.BAD_REQUEST({
        message: target.reason === "no_workspace" ? NO_WORKSPACE_MESSAGE : NO_COLUMN_MESSAGE,
      });
    }

    const result = await prisma.$transaction(async (tx) => {
      const action = await tx.action.create({
        data: {
          title: input.title,
          description: input.description,
          type: input.type,
          startDate: input.startDate,
          endDate: input.endDate,
          leadId: lead.id,
          // O tracking vem do lead, não do input: é ele que define a
          // coerência entre lead e action (ver Fase 4 do overview).
          trackingId: lead.trackingId,
          workspaceId: target.workspaceId,
          columnId: target.columnId,
          organizationId: context.org.id,
          createdBy: context.user.id,
          order: target.order,
          responsibles: {
            create: input.responsibles.map((userId) => ({ userId })),
          },
        },
      });

      await recordLeadHistory({
        leadId: lead.id,
        userId: context.user.id,
        action: LeadAction.ACTIVE,
        notes: `Ação criada: ${input.title}`,
        tx,
      });

      return { action };
    });

    return result;
  });
