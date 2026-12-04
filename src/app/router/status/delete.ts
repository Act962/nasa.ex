import { requiredAuthMiddleware } from "@/app/middlewares/auth";
import { base } from "@/app/middlewares/base";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import { findOrgStatus } from "@/features/trackings/server/tracking-org-scope";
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
    if (!(await findOrgStatus(input.statusId, context.org.id))) throw errors.NOT_FOUND();
    return deleteStatusRecord({ actor: toTrackingActor(context.user), statusId: input.statusId });
  });
