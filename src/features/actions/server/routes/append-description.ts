import { ORPCError } from "@orpc/server";
import { z } from "zod";
import { requiredAuthMiddleware } from "@/app/middlewares/auth";
import { base } from "@/app/middlewares/base";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import { logOrgActivity } from "@/features/admin/lib/org-activity-log";
import prisma from "@/lib/prisma";
import { appendTextToDescriptionDoc } from "../../lib/description-doc";
import { resolveActionAccess } from "../lib/can-edit-action";

// Texto da transcrição entra no fim da descrição que está no banco agora, não na que
// a tela carregou: um colega pode ter escrito durante a gravação (spec 0194).
export const appendActionDescription = base
  .use(requiredAuthMiddleware)
  .use(requireOrgMiddleware)
  .input(z.object({ actionId: z.string(), text: z.string().trim().min(1).max(50_000) }))
  .handler(async ({ input: { actionId, text }, context }) => {
    const access = await resolveActionAccess(actionId, { userId: context.user.id, org: context.org });
    if (!access) throw new ORPCError("NOT_FOUND", { message: "Ação não encontrada" });
    if (!access.canEdit) throw new ORPCError("FORBIDDEN", { message: "Você não tem permissão para editar esta ação" });

    const action = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "actions" WHERE id = ${actionId} FOR UPDATE`;
      const current = await tx.action.findUniqueOrThrow({ where: { id: actionId }, select: { description: true } });
      return tx.action.update({
        where: { id: actionId },
        data: { description: appendTextToDescriptionDoc(current.description, text) },
        select: { description: true, workspaceId: true, columnId: true },
      });
    });

    await logOrgActivity({
      organizationId: context.org.id,
      userId: context.user.id,
      userName: context.user.name ?? "Usuário",
      userEmail: context.user.email ?? "",
      action: "action.updated",
      resource: "action",
      resourceId: actionId,
      metadata: { changes: ["description"], workspaceId: action.workspaceId, columnId: action.columnId },
    });

    return { description: action.description ?? "" };
  });
