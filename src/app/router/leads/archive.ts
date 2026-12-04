import { base } from "@/app/middlewares/base";
import { requiredAuthMiddleware } from "../../middlewares/auth";
import { z } from "zod";
import { toTrackingActor, trashLeadRecord } from "@/features/trackings/server/tracking-commands";

export const archiveLead = base
  .route({
    method: "POST",
    path: "/archive/{leadId}",
    summary: "Archive lead",
    tags: ["Leads"],
  })
  .use(requiredAuthMiddleware)
  .input(z.object({ leadId: z.string() }))
  .handler(async ({ input, context }) => {
    const lead = await trashLeadRecord({ actor: toTrackingActor(context.user), leadId: input.leadId });
    return { lead };
  });
