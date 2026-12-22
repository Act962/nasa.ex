import { base } from "@/app/middlewares/base";
import { requiredAuthMiddleware } from "@/app/middlewares/auth";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import prisma from "@/lib/prisma";
import { z } from "zod";

const MAX_TRACKINGS = 500;

/** Salva a ordem pessoal dos trackings; não muda a ordem de mais ninguém. */
export const reorderTrackings = base
  .use(requiredAuthMiddleware)
  .use(requireOrgMiddleware)
  .route({
    method: "POST",
    path: "/trackings/reorder",
    summary: "Save the current user's tracking order",
    tags: ["Trackings"],
  })
  .input(z.object({ trackingIds: z.array(z.string()).min(1).max(MAX_TRACKINGS) }))
  .output(z.object({ success: z.boolean() }))
  .handler(async ({ context, input }) => {
    await prisma.$transaction(
      input.trackingIds.map((trackingId, position) =>
        prisma.trackingParticipant.updateMany({
          where: { userId: context.user.id, trackingId, tracking: { organizationId: context.org.id } },
          data: { position },
        }),
      ),
    );
    return { success: true };
  });
