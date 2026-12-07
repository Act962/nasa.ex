import { base } from "@/app/middlewares/base";
import { requiredAuthMiddleware } from "../../middlewares/auth";
import { z } from "zod";
import { isLeadTrackingParticipant } from "@/features/trackings/server/tracking-org-scope";
import { closeLeadRecord, toTrackingActor } from "@/features/trackings/server/tracking-commands";

export const updateLeadAction = base
  .route({
    method: "POST",
    path: "/update-action/{leadId}",
    summary: "Update lead action",
    tags: ["Leads"],
  })
  .use(requiredAuthMiddleware)
  .input(
    z.object({
      leadId: z.string(),
      // Ignorado: ganho ou perdido vem do tipo do motivo.
      action: z.enum(["LOSS", "WIN"]),
      reasonId: z.string(),
      observation: z.string().optional(),
    }),
  )
  .handler(async ({ input, context, errors }) => {
    // Mesma regra do leads.update: vale na visão de várias empresas do chat.
    if (!(await isLeadTrackingParticipant(input.leadId, context.user.id))) throw errors.NOT_FOUND();
    const { lead } = await closeLeadRecord({
      actor: toTrackingActor(context.user),
      leadId: input.leadId,
      reasonId: input.reasonId,
      observation: input.observation,
    });
    return { lead: { id: lead.id, statusId: lead.statusId, trackingId: lead.trackingId, tracking: { organizationId: lead.tracking.organizationId } } };
  });
