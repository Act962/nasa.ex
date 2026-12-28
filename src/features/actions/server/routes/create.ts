import { ACTION_RECURRENCES } from "@/features/actions/lib/action-recurrence";
import { requiredAuthMiddleware } from "@/app/middlewares/auth";
import { base } from "@/app/middlewares/base";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import { Prisma } from "@/generated/prisma/client";
import prisma from "@/lib/prisma";
import { z } from "zod";
import { logActivity } from "@/features/admin/lib/activity-logger";
import { requireVisibleLead } from "@/features/leads/server/client-journey";
import { EVENT_CATEGORY_VALUES, createWorkspaceAction } from "../lib/action-commands";
import {
  MAX_ACTION_ATTACHMENTS_ON_CREATE,
  actionAttachmentInputSchema,
} from "../../lib/audio-attachments";

export const createAction = base
  .use(requiredAuthMiddleware)
  .use(requireOrgMiddleware)
  .input(
    z.object({
      title: z.string().min(1, "Título é obrigatório"),
      description: z.string().optional(),
      priority: z.enum(["LOW", "MEDIUM", "HIGH", "URGENT"]),
      dueDate: z.date().optional(),
      startDate: z.date().optional(),
      recurrence: z.enum(ACTION_RECURRENCES).nullable().optional(),
      recurrenceEndsAt: z.date().nullable().optional(),
      workspaceId: z.string().min(1, "Workspace é obrigatório"),
      columnId: z.string().min(1, "Coluna é obrigatória"),
      leadId: z.string().min(1).optional(),
      orgProjectId: z.string().optional(),
      participantIds: z.array(z.string()).optional(),
      attachments: z
        .array(actionAttachmentInputSchema)
        .max(MAX_ACTION_ATTACHMENTS_ON_CREATE)
        .optional(),
      // Compartilhar com outras empresas (cross-org). Pra cada org:
      //  - Se user tem role owner/admin/moderador → cópia direta.
      //  - Se user é só member → cria ActionShare PENDING (Solicitar acesso).
      //  - Se user não é membro → ignora silenciosamente.
      targetOrgIds: z.array(z.string()).optional(),
      // ─── Calendário Público ──────────────────────────────────────────
      isPublic: z.boolean().optional(),
      eventCategory: z.enum(EVENT_CATEGORY_VALUES).nullable().optional(),
      state: z.string().nullable().optional(),
      city: z.string().nullable().optional(),
      address: z.string().nullable().optional(),
      registrationUrl: z.string().nullable().optional(),
    }),
  )
  .handler(async ({ input, context }) => {
    // Quem não enxerga o cliente não pode pô-lo no quadro, mesmo sabendo o id.
    if (input.leadId) await requireVisibleLead(context.org, context.user.id, input.leadId);
    const action = await createWorkspaceAction({
      organizationId: context.org.id,
      actor: {
        id: context.user.id,
        name: context.user.name,
        email: context.user.email,
        image: (context.user as { image?: string | null }).image,
      },
      input: {
        title: input.title,
        description: input.description,
        priority: input.priority,
        dueDate: input.dueDate,
        startDate: input.startDate,
        recurrence: input.recurrence,
        recurrenceEndsAt: input.recurrenceEndsAt,
        workspaceId: input.workspaceId,
        columnId: input.columnId,
        leadId: input.leadId,
        orgProjectId: input.orgProjectId,
        participantIds: input.participantIds,
        attachments: input.attachments,
        isPublic: input.isPublic,
        eventCategory: input.eventCategory,
        state: input.state,
        city: input.city,
        address: input.address,
        registrationUrl: input.registrationUrl,
      },
    });

    // ─── Compartilhamento cross-org ─────────────────────────────────────
    // Pra cada targetOrgId selecionado: cópia direta (user é owner/admin/
    // moderador) ou ActionShare PENDING (user é só member).
    const ROLES_DIRECT = ["owner", "admin", "moderador"] as const;
    const targetOrgIds = (input.targetOrgIds ?? []).filter(
      (id) => id !== context.org.id,
    );

    for (const targetOrgId of targetOrgIds) {
      try {
        const member = await prisma.member.findFirst({
          where: { userId: context.user.id, organizationId: targetOrgId },
          select: { role: true },
        });
        if (!member) continue; // user não é membro → ignora

        const canDirect = (ROLES_DIRECT as readonly string[]).includes(
          member.role,
        );

        if (canDirect) {
          // Cópia direta: cria action duplicada na org destino.
          // Pega primeiro workspace não-arquivado onde o user é membro
          // e primeira coluna por order.
          const targetWorkspace = await prisma.workspace.findFirst({
            where: {
              organizationId: targetOrgId,
              isArchived: false,
              OR: [
                { members: { some: { userId: context.user.id } } },
                { createdBy: context.user.id },
              ],
            },
            orderBy: { createdAt: "asc" },
            select: {
              id: true,
              columns: {
                orderBy: { order: "asc" },
                take: 1,
                select: { id: true },
              },
            },
          });
          if (!targetWorkspace || targetWorkspace.columns.length === 0) {
            // Sem workspace/coluna disponível → degrade pra PENDING.
            await prisma.actionShare.create({
              data: {
                sourceActionId: action.id,
                sourceOrgId: context.org.id,
                targetOrgId,
                requestedBy: context.user.id,
                status: "PENDING",
              },
            });
            continue;
          }

          const firstInCol = await prisma.action.findFirst({
            where: {
              columnId: targetWorkspace.columns[0].id,
              workspaceId: targetWorkspace.id,
            },
            orderBy: { order: "asc" },
            select: { order: true },
          });
          const targetOrder = firstInCol
            ? Prisma.Decimal.sub(firstInCol.order, 1)
            : new Prisma.Decimal(0);

          const copiedAction = await prisma.action.create({
            data: {
              title: input.title,
              description: input.description,
              priority: input.priority,
              dueDate: input.dueDate,
              startDate: input.startDate,
              workspaceId: targetWorkspace.id,
              organizationId: targetOrgId,
              order: targetOrder,
              columnId: targetWorkspace.columns[0].id,
              createdBy: context.user.id,
              isPublic: input.isPublic ?? false,
              eventCategory: input.eventCategory ?? undefined,
              state: input.state ?? undefined,
              city: input.city ?? undefined,
              address: input.address ?? undefined,
              registrationUrl: input.registrationUrl ?? undefined,
              ...(input.attachments?.length
                ? { attachments: input.attachments }
                : {}),
              participants: {
                create: [{ userId: context.user.id }],
              },
            },
          });

          // Registra a ligação via ActionShare (status APPROVED) pra
          // manter rastreabilidade.
          await prisma.actionShare.create({
            data: {
              sourceActionId: action.id,
              sourceOrgId: context.org.id,
              targetOrgId,
              targetWorkspaceId: targetWorkspace.id,
              requestedBy: context.user.id,
              status: "APPROVED",
              approvedBy: context.user.id,
              approvedAt: new Date(),
              copiedActionId: copiedAction.id,
            },
          });

          await logActivity({
            organizationId: context.org.id,
            userId: context.user.id,
            userName: context.user.name,
            userEmail: context.user.email,
            userImage: (context.user as any).image,
            appSlug: "workspace",
            subAppSlug: "workspace-actions",
            featureKey: "workspace.action.shared_direct",
            action: "workspace.action.shared_direct",
            actionLabel: `Compartilhou "${action.title}" diretamente com outra empresa`,
            resource: action.title,
            resourceId: action.id,
            metadata: { targetOrgId, copiedActionId: copiedAction.id },
          });
        } else {
          // User é só member → cria PENDING (mesmo flow do shareAction).
          // Evita duplicar se já houver PENDING.
          const existing = await prisma.actionShare.findFirst({
            where: {
              sourceActionId: action.id,
              targetOrgId,
              status: "PENDING",
            },
            select: { id: true },
          });
          if (existing) continue;

          await prisma.actionShare.create({
            data: {
              sourceActionId: action.id,
              sourceOrgId: context.org.id,
              targetOrgId,
              requestedBy: context.user.id,
              status: "PENDING",
            },
          });

          await logActivity({
            organizationId: context.org.id,
            userId: context.user.id,
            userName: context.user.name,
            userEmail: context.user.email,
            userImage: (context.user as any).image,
            appSlug: "workspace",
            subAppSlug: "workspace-actions",
            featureKey: "workspace.action.shared_pending",
            action: "workspace.action.shared_pending",
            actionLabel: `Solicitou compartilhamento de "${action.title}" com outra empresa`,
            resource: action.title,
            resourceId: action.id,
            metadata: { targetOrgId },
          });
        }
      } catch (err) {
        console.error(
          "[action.create] cross-org share failed for targetOrgId=",
          targetOrgId,
          err,
        );
      }
    }

    return {
      action,
    };
  });
