import { requiredAuthMiddleware } from "@/app/middlewares/auth";
import { base } from "@/app/middlewares/base";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import { resolveWorkspaceTrackingId } from "@/features/actions/lib/workspace-tracking";
import { Prisma } from "@/generated/prisma/client";
import prisma from "@/lib/prisma";
import { z } from "zod";

export const promoteSubAction = base
  .use(requiredAuthMiddleware)
  .use(requireOrgMiddleware)
  .input(
    z.object({
      subActionId: z.string(),
    }),
  )
  .handler(async ({ input, context, errors }) => {
    const subAction = await prisma.subActions.findFirst({
      where: {
        id: input.subActionId,
        action: { workspace: { organizationId: context.org.id } },
      },
      include: {
        steps: { orderBy: { order: "asc" } },
        action: {
          select: {
            id: true,
            workspaceId: true,
            columnId: true,
            dueDate: true,
            startDate: true,
            trackingId: true,
            organizationId: true,
          },
        },
      },
    });

    if (!subAction) {
      throw errors.NOT_FOUND({ message: "Sub-ação não encontrada" });
    }

    // Find the first action in the column to set a new order (place before it)
    const firstAction = await prisma.action.findFirst({
      where: { columnId: subAction.action.columnId },
      orderBy: { order: "asc" },
    });

    const newOrder = firstAction
      ? Prisma.Decimal.sub(firstAction.order, 1)
      : new Prisma.Decimal(0);

    // Resolve do workspace em vez de copiar da action-pai: ações criadas
    // antes da Fase 2 têm `trackingId` nulo e propagariam o nulo adiante.
    const trackingId = await resolveWorkspaceTrackingId(
      subAction.action.workspaceId,
    );

    const [newAction] = await prisma.$transaction([
      prisma.action.create({
        data: {
          title: subAction.title,
          description: subAction.description,
          dueDate: subAction.finishDate ?? subAction.action.dueDate,
          workspaceId: subAction.action.workspaceId,
          columnId: subAction.action.columnId,
          trackingId,
          organizationId: subAction.action.organizationId,
          createdBy: context.user.id,
          order: newOrder,
          participants: {
            create: { userId: context.user.id },
          },
          // Os subitens viram o checklist da ação nova, em vez de sumir com o item.
          subActions: {
            create: subAction.steps.map((step, order) => ({ title: step.title, isDone: step.isDone, order })),
          },
        },
      }),
      prisma.subActions.delete({ where: { id: input.subActionId } }),
    ]);

    return { action: newAction, parentActionId: subAction.action.id };
  });
