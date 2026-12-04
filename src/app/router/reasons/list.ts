import { base } from "@/app/middlewares/base";
import { requiredAuthMiddleware } from "../../middlewares/auth";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import prisma from "@/lib/prisma";
import { findOrgTracking } from "@/features/trackings/server/tracking-org-scope";
import { isTrackingParticipant } from "@/features/leads/lib/tracking-participant-guard";
import { z } from "zod";

export const listReasons = base
  .use(requiredAuthMiddleware)
  .use(requireOrgMiddleware)
  .route({
    method: "GET",
    summary: "List reasons",
    tags: ["Reasons"],
  })
  .input(
    z.object({
      type: z.enum(["WIN", "LOSS"]),
      trackingId: z.string(),
    })
  )
  .output(
    z.object({
      reasons: z.array(
        z.object({
          id: z.string(),
          name: z.string(),
          type: z.enum(["WIN", "LOSS"]),
        })
      ),
    })
  )
  .handler(async ({ input, context, errors }) => {
    // O modal de ganho/perda também abre pelo chat com lead de outra empresa do usuário.
    const canRead =
      (await isTrackingParticipant(input.trackingId, context.user.id)) ||
      !!(await findOrgTracking(input.trackingId, context.org.id));
    if (!canRead) throw errors.NOT_FOUND();
    const reasons = await prisma.winLossReason.findMany({
      select: {
        id: true,
        name: true,
        type: true,
      },
      where: {
        trackingId: input.trackingId,
        type: input.type,
      },
      orderBy: {
        createdAt: "asc",
      },
    });

    return {
      reasons,
    };
  });
