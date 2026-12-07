import { base } from "@/app/middlewares/base";
import { requiredAuthMiddleware } from "../../middlewares/auth";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import { findOrgStatus , canEditTracking, TRACKING_VIEW_ONLY_MESSAGE } from "@/features/trackings/server/tracking-org-scope";
import { z } from "zod";
import { updateStatusRecord } from "@/features/trackings/server/tracking-commands";

export const updateStatus = base
  .use(requiredAuthMiddleware)
  .use(requireOrgMiddleware)
  .route({
    method: "PUT",
    summary: "Update a status",
    tags: ["Status"],
  })
  .input(
    z.object({
      // Todos opcionais: update parcial (só nome, só cor, só SLA).
      name: z.string().optional(),
      color: z.string().optional(),
      // Horas de SLA (1h a 365 dias). `null` limpa; ausente não mexe.
      slaHours: z.number().int().min(1).max(8760).nullable().optional(),
      statusId: z.string(),
    }),
  )
  .output(
    z.object({
      trackingId: z.string(),
      statusName: z.string(),
    }),
  )
  .handler(async ({ input, context, errors }) => {
    const statusExists = await findOrgStatus(input.statusId, context.org.id);

    if (!statusExists) {
      throw errors.NOT_FOUND();
    }
    if (!(await canEditTracking(statusExists.trackingId, context.user.id, context.org.id))) throw errors.FORBIDDEN({ message: TRACKING_VIEW_ONLY_MESSAGE });

    const status = await updateStatusRecord(input);

    return {
      trackingId: status.trackingId,
      statusName: status.name,
    };
  });
