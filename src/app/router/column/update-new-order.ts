import { base } from "@/app/middlewares/base";
import { requiredAuthMiddleware } from "../../middlewares/auth";
import { requireOrgMiddleware } from "../../middlewares/org";
import prisma from "@/lib/prisma";
import { z } from "zod";
import { Decimal } from "@prisma/client/runtime/client";
import { findColumnInOrg } from "@/features/workspace/server/lib/workspace-access";
import { assertCanEditWorkspaceColumns } from "@/features/workspace/server/lib/column-write-guard";

export const updateNewOrder = base
  .use(requiredAuthMiddleware)
  .use(requireOrgMiddleware)
  .route({
    method: "PATCH",
    summary: "Update column order",
    tags: ["Column"],
  })
  .input(
    z.object({
      id: z.string(),
      beforeId: z.string().optional().nullable(),
      afterId: z.string().optional().nullable(),
    }),
  )
  .output(
    z.object({
      success: z.boolean(),
      workspaceId: z.string(),
    }),
  )
  .handler(async ({ input, context, errors }) => {
    const { id, beforeId, afterId } = input;

    const current = await findColumnInOrg(id, context.org.id);
    if (!current) {
      throw errors.NOT_FOUND({ message: "Coluna não encontrada" });
    }
    await assertCanEditWorkspaceColumns(
      current.workspaceId,
      context.org.id,
      context.user.id,
    );

    const result = await prisma.$transaction(async (tx) => {
      let newOrder: Decimal;

      // Vizinhas precisam ser do mesmo quadro: id de outro workspace não pode
      // influenciar (nem revelar) a ordem.
      const [before, after] = await Promise.all([
        beforeId
          ? tx.workspaceColumn.findFirst({
              where: { id: beforeId, workspaceId: current.workspaceId },
              select: { order: true },
            })
          : null,
        afterId
          ? tx.workspaceColumn.findFirst({
              where: { id: afterId, workspaceId: current.workspaceId },
              select: { order: true },
            })
          : null,
      ]);

      if ((beforeId && !before) || (afterId && !after)) {
        throw errors.BAD_REQUEST({
          message: "Coluna vizinha não pertence a este quadro",
        });
      }

      if (before && after) {
        newOrder = Decimal.add(before.order, after.order).div(2);
      } else if (before) {
        newOrder = Decimal.add(before.order, 1000);
      } else if (after) {
        newOrder = Decimal.sub(after.order, 1000);
      } else {
        // Only column
        newOrder = new Decimal(1000);
      }

      const column = await tx.workspaceColumn.update({
        where: { id },
        data: {
          order: newOrder,
        },
      });

      return {
        success: true,
        workspaceId: column.workspaceId,
      };
    });

    return result;
  });
