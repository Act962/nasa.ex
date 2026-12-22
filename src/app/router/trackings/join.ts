import { base } from "@/app/middlewares/base";
import { requiredAuthMiddleware } from "@/app/middlewares/auth";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import { addTrackingParticipantsRecord, toTrackingActor } from "@/features/trackings/server/tracking-commands";
import { findOrgTracking, isOrgManager } from "@/features/trackings/server/tracking-org-scope";
import { z } from "zod";

/** O gestor da empresa entra num tracking de que ainda não participa; fica no registro de atividades. */
export const joinTracking = base
  .use(requiredAuthMiddleware)
  .use(requireOrgMiddleware)
  .route({
    method: "POST",
    path: "/trackings/join",
    summary: "Join a tracking as an organization manager",
    tags: ["Trackings"],
  })
  .input(z.object({ trackingId: z.string() }))
  .output(z.object({ success: z.boolean() }))
  .handler(async ({ context, input, errors }) => {
    if (!(await findOrgTracking(input.trackingId, context.org.id))) throw errors.NOT_FOUND();
    if (!(await isOrgManager(context.user.id, context.org.id))) {
      throw errors.FORBIDDEN({ message: "Só gestores da empresa entram sozinhos em um tracking. Peça a um deles para adicionar você." });
    }
    await addTrackingParticipantsRecord({
      actor: toTrackingActor(context.user),
      organizationId: context.org.id,
      trackingId: input.trackingId,
      userIds: [context.user.id],
      role: "ADMIN",
    });
    return { success: true };
  });
