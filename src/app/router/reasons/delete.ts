import { base } from "@/app/middlewares/base";
import { requiredAuthMiddleware } from "../../middlewares/auth";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import prisma from "@/lib/prisma";
import { findOrgReason , canEditTracking, TRACKING_VIEW_ONLY_MESSAGE } from "@/features/trackings/server/tracking-org-scope";
import { z } from "zod";

export const deleteReason = base
  .use(requiredAuthMiddleware)
  .use(requireOrgMiddleware)
  .input(
    z.object({
      id: z.string(),
    })
  )
  .handler(async ({ input, context, errors }) => {
    const reasonExists = await findOrgReason(input.id, context.org.id);

    if (!reasonExists) {
      throw errors.NOT_FOUND();
    }
    if (!(await canEditTracking(reasonExists.trackingId, context.user.id, context.org.id))) throw errors.FORBIDDEN({ message: TRACKING_VIEW_ONLY_MESSAGE });

    await prisma.winLossReason.delete({
      where: {
        id: input.id,
      },
    });
  });
