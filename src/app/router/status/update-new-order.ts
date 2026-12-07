import { base } from "@/app/middlewares/base";
import { requiredAuthMiddleware } from "../../middlewares/auth";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import prisma from "@/lib/prisma";
import { findOrgStatus , canEditTracking, TRACKING_VIEW_ONLY_MESSAGE } from "@/features/trackings/server/tracking-org-scope";
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";

export const updateNewOrder = base
  .use(requiredAuthMiddleware)
  .use(requireOrgMiddleware)
  .route({
    method: "PATCH",
    summary: "Update status order position",
    tags: ["Status"],
  })
  .input(
    z.object({
      id: z.string(),
      order: z.string(),
    }),
  )

  .handler(async ({ input, context, errors }) => {
    const status = await findOrgStatus(input.id, context.org.id);

    if (!status) {
      throw errors.NOT_FOUND({
        message: "Status not found",
      });
    }
    if (!(await canEditTracking(status.trackingId, context.user.id, context.org.id))) throw errors.FORBIDDEN({ message: TRACKING_VIEW_ONLY_MESSAGE });

    const statusUpdated = await prisma.status.update({
      where: {
        id: input.id,
      },
      data: {
        order: Prisma.Decimal(input.order),
      },
    });

    return {
      success: true,
      status: statusUpdated,
    };
  });
