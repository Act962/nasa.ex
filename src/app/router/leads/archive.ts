import { base } from "@/app/middlewares/base";
import { requiredAuthMiddleware } from "../../middlewares/auth";
import { z } from "zod";
import { isLeadTrackingParticipant } from "@/features/trackings/server/tracking-org-scope";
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
  .handler(async ({ input, context, errors }) => {
    // Mesma regra do leads.update: vale na visão de várias empresas do chat.
    if (!(await isLeadTrackingParticipant(input.leadId, context.user.id))) throw errors.NOT_FOUND();
    const lead = await trashLeadRecord({ actor: toTrackingActor(context.user), leadId: input.leadId });
    return { lead };
  });
