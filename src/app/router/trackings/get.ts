import { findReadableTracking } from "@/features/trackings/server/tracking-org-scope";
import { z } from "zod";
import { base } from "../../middlewares/base";
import { requiredAuthMiddleware } from "../../middlewares/auth";
import { requireOrgMiddleware } from "../../middlewares/org";

export const getTracking = base
  .use(requiredAuthMiddleware)
  .use(requireOrgMiddleware)
  .route({
    method: "GET",
    summary: "Get a tracking",
    tags: ["Trackings"],
  })
  .input(
    z.object({
      trackingId: z.string(),
    }),
  )
  .output(
    z.object({
      tracking: z.object({
        id: z.string(),
        name: z.string(),
        createdAt: z.date(),
        updatedAt: z.date(),
        organizationId: z.string(),
        description: z.string().nullable(),
        isTemplate: z.boolean(),
      }),
    }),
  )
  .handler(async ({ input, context, errors }) => {
    const tracking = await findReadableTracking(input.trackingId, context.user.id);

    if (!tracking) {
      throw errors.NOT_FOUND();
    }

    return {
      tracking: tracking,
    };
  });
