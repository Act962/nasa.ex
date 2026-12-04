import { base } from "@/app/middlewares/base";
import { requiredAuthMiddleware } from "../../middlewares/auth";
import { z } from "zod";
import prisma from "@/lib/prisma";
import { removeLeadTagsRecord } from "@/features/leads/server/lead-commands";
import { isTrackingParticipant } from "@/features/leads/lib/tracking-participant-guard";

export const removeTagsFromLead = base
  .use(requiredAuthMiddleware)
  .route({
    path: "/leads/remove-tags",
    method: "POST",
  })
  .input(
    z.object({
      leadId: z.string(),
      tagIds: z.array(z.string()).min(1),
    }),
  )
  .handler(async ({ input, context, errors }) => {
    // Mesma regra do addTagsToLead: só participante do funil do lead (spec 0160).
    const lead = await prisma.lead.findUnique({
      where: { id: input.leadId },
      select: { trackingId: true },
    });
    if (!lead || !(await isTrackingParticipant(lead.trackingId, context.user.id))) {
      throw errors.NOT_FOUND({ message: "Lead não encontrado" });
    }

    return removeLeadTagsRecord({ actor: {
        id: context.user.id,
        name: context.user.name,
        email: context.user.email,
        image: (context.user as { image?: string | null }).image,
      }, leadId: input.leadId, tagIds: input.tagIds });
  });
