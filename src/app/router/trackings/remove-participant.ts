import { requiredAuthMiddleware } from "@/app/middlewares/auth";
import { base } from "@/app/middlewares/base";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import { ParticipantRole } from "@/generated/prisma/enums";
import { removeTrackingParticipantRecord, toTrackingActor } from "@/features/trackings/server/tracking-commands";
import { canManageTracking, findOrgTracking } from "@/features/trackings/server/tracking-org-scope";
import prisma from "@/lib/prisma";
import { z } from "zod";

export const removeParticipant = base
  .use(requiredAuthMiddleware)
  .use(requireOrgMiddleware)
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
  .handler(async ({ input, context, errors }) => {
    if (!(await findOrgTracking(input.trackingId, context.org.id))) throw errors.NOT_FOUND();
    if (!(await canManageTracking(input.trackingId, context.user.id, context.org.id))) {
      throw errors.FORBIDDEN({ message: "Só o dono ou um administrador do funil remove participantes." });
    }

    // Mesma regra da tela: o dono do funil não sai por aqui.
    const target = await prisma.trackingParticipant.findUnique({
      where: { userId_trackingId: { userId: input.participantId, trackingId: input.trackingId } },
      select: { role: true },
    });
    if (target?.role === "OWNER") throw errors.FORBIDDEN({ message: "O dono do funil não pode ser removido." });

    return removeTrackingParticipantRecord({
      actor: toTrackingActor(context.user),
      trackingId: input.trackingId,
      userId: input.participantId,
    });
  });
