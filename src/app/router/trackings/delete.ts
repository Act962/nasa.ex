import prisma from "@/lib/prisma";
import { z } from "zod";
import { base } from "../../middlewares/base";
import { requiredAuthMiddleware } from "../../middlewares/auth";
import { requireOrgMiddleware } from "../../middlewares/org";
import { archiveTrackingRecord, toTrackingActor } from "@/features/trackings/server/tracking-commands";
import { findOrgTracking, ORG_MANAGER_ROLES } from "@/features/trackings/server/tracking-org-scope";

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

    const trackingExists = await findOrgTracking(input.trackingId, org.id);

    if (!trackingExists) {
      throw errors.NOT_FOUND();
    }

    const member = await prisma.member.findUnique({
      where: {
        userId_organizationId: {
          userId: user.id,
          organizationId: org.id,
        },
      },
    });

    if (!member || !ORG_MANAGER_ROLES.includes(member.role)) {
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
