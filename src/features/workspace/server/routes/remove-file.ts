import { requiredAuthMiddleware } from "@/app/middlewares/auth";
import { base } from "@/app/middlewares/base";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import type { Prisma } from "@/generated/prisma/client";
import prisma from "@/lib/prisma";
import { logOrgActivity } from "@/features/admin/lib/org-activity-log";
import { z } from "zod";

export const removeFileAction = base
  .use(requiredAuthMiddleware)
  .use(requireOrgMiddleware)
  .input(
    z.object({
      actionId: z.string(),
      attachmentId: z.string(),
    }),
  )
  .handler(async ({ input, context, errors }) => {
    const { actionId, attachmentId } = input;

    // Fora do try: o catch abaixo converte tudo em 500 e engoliria o motivo
    // real da recusa.
    const existingAction = await prisma.action.findFirst({
      where: {
        id: actionId,
        workspace: { organizationId: context.org.id },
      },
      select: { workspaceId: true, columnId: true },
    });

    if (!existingAction) {
      throw errors.NOT_FOUND({ message: "Ação não encontrada" });
    }

    try {
      const action = await prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM "actions" WHERE id = ${actionId} FOR UPDATE`;
        const current = await tx.action.findUniqueOrThrow({
          where: { id: actionId },
          select: { attachments: true },
        });
        const currentAttachments = Array.isArray(current.attachments)
          ? (current.attachments as Prisma.InputJsonValue[])
          : [];
        return tx.action.update({
          where: { id: actionId },
          data: {
            attachments: currentAttachments.filter(
              (attachment) =>
                (attachment as { url?: string }).url !== attachmentId,
            ),
          },
        });
      });

      // Cópia da ação (inclusive em outra empresa) usa o mesmo arquivo: só apaga
      // do armazenamento quando nenhuma ação aponta mais para ele.
      const otherActionWithFile = await prisma.action.findFirst({
        where: { attachments: { array_contains: [{ url: attachmentId }] } },
        select: { id: true },
      });
      if (!otherActionWithFile) {
        await fetch(`${process.env.NEXT_PUBLIC_APP_URL}/api/s3/delete`, {
          method: "DELETE",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            key: attachmentId,
          }),
        }).catch((error: unknown) =>
          console.error("[remove-file] arquivo não apagado do storage", error),
        );
      }

      await logOrgActivity({
        organizationId: context.org.id,
        userId: context.user.id,
        userName: context.user.name ?? "Usuário",
        userEmail: context.user.email ?? "",
        action: "action.updated",
        resource: "action",
        resourceId: actionId,
        metadata: {
          changes: ["attachments"],
          removedAttachmentId: attachmentId,
          workspaceId: existingAction.workspaceId,
          columnId: existingAction.columnId,
        },
      });

      return { action };
    } catch (error) {
      console.log(error);
      throw errors.INTERNAL_SERVER_ERROR();
    }
  });
