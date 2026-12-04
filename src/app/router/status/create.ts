import { base } from "@/app/middlewares/base";
import { requiredAuthMiddleware } from "../../middlewares/auth";
import prisma from "@/lib/prisma";
import { z } from "zod";
import { createStatusRecord, toTrackingActor } from "@/features/trackings/server/tracking-commands";

export const createStatus = base
  .use(requiredAuthMiddleware)
  .route({
    method: "POST",
    summary: "Create a status",
    tags: ["Status"],
  })
  .input(
    z.object({
      name: z.string(),
      color: z.string().optional(),
      trackingId: z.string(),
    }),
  )
  .output(
    z.object({
      trackingId: z.string(),
      statusName: z.string(),
    }),
  )
  .handler(async ({ input, context, errors }) => {
    const tracking = await prisma.tracking.findUnique({ where: { id: input.trackingId }, select: { organizationId: true } });
    if (!tracking) throw errors.NOT_FOUND;

    const status = await createStatusRecord({
      actor: toTrackingActor(context.user),
      organizationId: tracking.organizationId,
      trackingId: input.trackingId,
      name: input.name,
      color: input.color,
    });

    return {
      statusName: status.name,
      trackingId: status.trackingId,
    };
  });
