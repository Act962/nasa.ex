import { base } from "@/app/middlewares/base";
import { requiredAuthMiddleware } from "../../middlewares/auth";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import prisma from "@/lib/prisma";
import { findOrgTracking , canEditTracking, TRACKING_VIEW_ONLY_MESSAGE } from "@/features/trackings/server/tracking-org-scope";
import { z } from "zod";

export const createReason = base
  .use(requiredAuthMiddleware)
  .use(requireOrgMiddleware)
  .input(
    z.object({
      name: z.string(),
      type: z.enum(["WIN", "LOSS"]),
      trackingId: z.string(),
    })
  )
  .output(
    z.object({
      reasonId: z.string(),
    })
  )
  .handler(async ({ input, context, errors }) => {
    if (!(await findOrgTracking(input.trackingId, context.org.id))) throw errors.NOT_FOUND();
    if (!(await canEditTracking(input.trackingId, context.user.id, context.org.id))) throw errors.FORBIDDEN({ message: TRACKING_VIEW_ONLY_MESSAGE });
    const reason = await prisma.winLossReason.create({
      data: {
        name: input.name,
        type: input.type,
        trackingId: input.trackingId,
      },
    });

    return {
      reasonId: reason.id,
    };
  });
