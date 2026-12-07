import { requiredAuthMiddleware } from "@/app/middlewares/auth";
import { base } from "@/app/middlewares/base";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import { findOrgStatus , canEditTracking, TRACKING_VIEW_ONLY_MESSAGE } from "@/features/trackings/server/tracking-org-scope";
import { deleteStatusRecord, toTrackingActor } from "@/features/trackings/server/tracking-commands";
import { z } from "zod";

export const deleteStatus = base
  .use(requiredAuthMiddleware)
  .use(requireOrgMiddleware)
  .input(
    z.object({
      statusId: z.string(),
    }),
  )
  .handler(async ({ input, context, errors }) => {
    const status = await findOrgStatus(input.statusId, context.org.id);
    if (!status) throw errors.NOT_FOUND();
    if (!(await canEditTracking(status.trackingId, context.user.id, context.org.id))) throw errors.FORBIDDEN({ message: TRACKING_VIEW_ONLY_MESSAGE });
    return deleteStatusRecord({ actor: toTrackingActor(context.user), statusId: input.statusId });
  });
