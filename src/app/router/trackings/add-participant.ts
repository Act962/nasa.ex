import { requiredAuthMiddleware } from "@/app/middlewares/auth";
import { base } from "@/app/middlewares/base";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import { addTrackingParticipantsRecord, toTrackingActor } from "@/features/trackings/server/tracking-commands";
import {
  ADD_PARTICIPANT_FORBIDDEN_MESSAGE,
  canManageTracking,
  findOrgTracking,
} from "@/features/trackings/server/tracking-org-scope";
import { z } from "zod";

// Sem OWNER, como no MCP: ninguém concede a posse do funil por aqui.
const assignableRoleSchema = z.enum(["ADMIN", "MEMBER", "VIEWER"]);

export const addParticipant = base
  .use(requiredAuthMiddleware)
  .use(requireOrgMiddleware)
  .route({
    method: "POST",
    path: "/trackings/add-participant",
    summary: "Add participant to tracking",
  })
  .input(
    z.object({
      trackingId: z.string(),
      participantIds: z.array(z.string()).min(1),
      role: assignableRoleSchema,
    }),
  )
  .output(z.object({ success: z.boolean() }))
  .handler(async ({ context, errors, input }) => {
    if (!(await findOrgTracking(input.trackingId, context.org.id))) {
      throw errors.NOT_FOUND({ message: "Tracking não encontrado" });
    }
    if (!(await canManageTracking(input.trackingId, context.user.id, context.org.id))) {
      throw errors.FORBIDDEN({ message: ADD_PARTICIPANT_FORBIDDEN_MESSAGE });
    }

    await addTrackingParticipantsRecord({
      actor: toTrackingActor(context.user),
      organizationId: context.org.id,
      trackingId: input.trackingId,
      userIds: input.participantIds,
      role: input.role,
    });
    return { success: true };
  });
