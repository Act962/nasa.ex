import { requiredAuthMiddleware } from "@/app/middlewares/auth";
import { base } from "@/app/middlewares/base";
import { ParticipantRole } from "@/generated/prisma/enums";
import { removeTrackingParticipantRecord, toTrackingActor } from "@/features/trackings/server/tracking-commands";
import { z } from "zod";

export const removeParticipant = base
  .use(requiredAuthMiddleware)
  .route({
    method: "DELETE",
    path: "/trackings/remove-participant",
    summary: "Remove participant from tracking",
  })
  .input(
    z.object({
      trackingId: z.string(),
      participantId: z.string(),
    })
  )
  .output(
    z.object({
      trackingName: z.string(),
      participantName: z.string(),
      role: z.custom<ParticipantRole>(),
    })
  )
  .handler(async ({ input, context }) => {
    return removeTrackingParticipantRecord({
      actor: toTrackingActor(context.user),
      trackingId: input.trackingId,
      userId: input.participantId,
    });
  });
