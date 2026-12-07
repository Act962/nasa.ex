import { base } from "@/app/middlewares/base";
import { requiredAuthMiddleware } from "../../middlewares/auth";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import { findOrgTracking , canEditTracking, TRACKING_VIEW_ONLY_MESSAGE } from "@/features/trackings/server/tracking-org-scope";
import { z } from "zod";
import { createStatusRecord, toTrackingActor } from "@/features/trackings/server/tracking-commands";

export const createStatus = base
  .use(requiredAuthMiddleware)
  .use(requireOrgMiddleware)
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
    const tracking = await findOrgTracking(input.trackingId, context.org.id);
    if (!tracking) throw errors.NOT_FOUND();
    if (!(await canEditTracking(tracking.id, context.user.id, context.org.id))) throw errors.FORBIDDEN({ message: TRACKING_VIEW_ONLY_MESSAGE });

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
