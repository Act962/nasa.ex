import prisma from "@/lib/prisma";
import { z } from "zod";
import { base } from "../../middlewares/base";
import { requiredAuthMiddleware } from "../../middlewares/auth";
import { requireOrgMiddleware } from "../../middlewares/org";
import { archiveTrackingRecord, toTrackingActor } from "@/features/trackings/server/tracking-commands";

export const deleteTracking = base
  .use(requiredAuthMiddleware)
  .use(requireOrgMiddleware)
  .route({
    method: "DELETE",
    summary: "Archive a tracking for 30 days before permanent deletion",
    tags: ["Trackings"],
  })
  .input(
    z.object({
      trackingId: z.string(),
    }),
  )
  .output(
    z.object({
      trackingName: z.string(),
    }),
  )
  .handler(async ({ input, errors, context }) => {
    const { user, org } = context;

    const trackingExists = await prisma.tracking.findUnique({
      where: { id: input.trackingId },
      select: { organizationId: true },
    });

    if (!trackingExists) {
      throw errors.NOT_FOUND;
    }

    const member = await prisma.member.findUnique({
      where: {
        userId_organizationId: {
          userId: user.id,
          organizationId: org.id,
        },
      },
    });

    if (!member || !["owner", "admin", "moderador"].includes(member.role)) {
      throw errors.FORBIDDEN({
        message: "Você não tem permissão para arquivar este tracking",
      });
    }

    const result = await archiveTrackingRecord({
      actor: toTrackingActor(user),
      organizationId: trackingExists.organizationId,
      trackingId: input.trackingId,
    });

    return {
      trackingName: result.name,
    };
  });
