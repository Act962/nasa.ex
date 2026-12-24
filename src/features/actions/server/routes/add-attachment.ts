import { ORPCError } from "@orpc/server";
import { z } from "zod";
import { requiredAuthMiddleware } from "@/app/middlewares/auth";
import { base } from "@/app/middlewares/base";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import type { Prisma } from "@/generated/prisma/client";
import { logOrgActivity } from "@/features/admin/lib/org-activity-log";
import prisma from "@/lib/prisma";
import { actionAttachmentInputSchema } from "../../lib/audio-attachments";
import { resolveActionAccess } from "../lib/can-edit-action";

// Acrescenta um anexo lendo a lista atual com a linha travada: o envio de uma reunião
// leva minutos, e regravar a lista da tela apagaria o que entrou nesse tempo (spec 0194).
export const addActionAttachment = base
  .use(requiredAuthMiddleware)
  .use(requireOrgMiddleware)
  .input(z.object({ actionId: z.string(), attachment: actionAttachmentInputSchema }))
  .handler(async ({ input: { actionId, attachment }, context }) => {
    const access = await resolveActionAccess(actionId, { userId: context.user.id, org: context.org });
    if (!access) throw new ORPCError("NOT_FOUND", { message: "Ação não encontrada" });
    if (!access.canEdit) throw new ORPCError("FORBIDDEN", { message: "Você não tem permissão para editar esta ação" });

    const action = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "actions" WHERE id = ${actionId} FOR UPDATE`;
      const current = await tx.action.findUniqueOrThrow({ where: { id: actionId }, select: { attachments: true } });
      const attachments = Array.isArray(current.attachments) ? (current.attachments as Prisma.InputJsonValue[]) : [];
      return tx.action.update({ where: { id: actionId }, data: { attachments: [...attachments, attachment] } });
    });

    await logOrgActivity({
      organizationId: context.org.id,
      userId: context.user.id,
      userName: context.user.name ?? "Usuário",
      userEmail: context.user.email ?? "",
      action: "action.updated",
      resource: "action",
      resourceId: actionId,
      metadata: { changes: ["attachments"], workspaceId: action.workspaceId, columnId: action.columnId },
    });

    return { action };
  });
