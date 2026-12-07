import { z } from "zod";
import { base } from "../../middlewares/base";
import { requiredAuthMiddleware } from "../../middlewares/auth";
import { requireOrgMiddleware } from "../../middlewares/org";
import { createTrackingRecord, toTrackingActor } from "@/features/trackings/server/tracking-commands";

export const createTracking = base
  .use(requiredAuthMiddleware)
  .use(requireOrgMiddleware)
  .route({
    method: "POST",
    summary: "Create a tracking",
    tags: ["Trackings"],
  })
  .input(
    z.object({
      name: z.string(),
      description: z.string().optional(),
    }),
  )
  .output(
    z.object({
      trackingId: z.string(),
      trackingName: z.string(),
    }),
  )
  .handler(async ({ input, context }) => {
    const tracking = await createTrackingRecord({
      actor: toTrackingActor(context.user),
      organizationId: context.org.id,
      name: input.name,
      description: input.description,
    });
    return { trackingId: tracking.id, trackingName: tracking.name };
  });
