import { findOrgTracking , canEditTracking, TRACKING_VIEW_ONLY_MESSAGE } from "@/features/trackings/server/tracking-org-scope";
import { z } from "zod";
import { base } from "../../middlewares/base";
import { requiredAuthMiddleware } from "../../middlewares/auth";
import { requireOrgMiddleware } from "../../middlewares/org";
import { toTrackingActor, updateTrackingRecord } from "@/features/trackings/server/tracking-commands";

export const updateTracking = base
  .use(requiredAuthMiddleware)
  .use(requireOrgMiddleware)
  .route({
    method: "PUT",
    summary: "Update a tracking",
    tags: ["Trackings"],
  })
  .input(
    z.object({
      trackingId: z.string(),
      name: z.string().optional(),
      description: z.string().optional(),
      // Aparência do card no dashboard de Tracking.
      cardBorderColor: z.string().nullable().optional(),
      cardBackgroundImage: z.string().nullable().optional(),
      // Raio do filter blur em px (0-30). Default no DB = 8.
      cardBackgroundBlur: z.number().int().min(0).max(30).optional(),
      // Opacidade da imagem em % (0-100). Default no DB = 25.
      cardBackgroundOpacity: z.number().int().min(0).max(100).optional(),
      // Aparência do KANBAN (view de pipeline).
      kanbanCardBackgroundColor: z.string().nullable().optional(),
      kanbanCardBorderColor: z.string().nullable().optional(),
      kanbanCardBackgroundOpacity: z.number().int().min(0).max(100).optional(),
      kanbanColumnBackgroundColor: z.string().nullable().optional(),
      kanbanColumnBorderColor: z.string().nullable().optional(),
      kanbanColumnBackgroundOpacity: z.number().int().min(0).max(100).optional(),
      kanbanBackgroundColor: z.string().nullable().optional(),
      kanbanBackgroundImage: z.string().nullable().optional(),
      kanbanBackgroundBlur: z.number().int().min(0).max(30).optional(),
      kanbanBackgroundOpacity: z.number().int().min(0).max(100).optional(),
    }),
  )
  .output(
    z.object({
      trackingName: z.string(),
    }),
  )
  .handler(async ({ input, context, errors }) => {
    const trackingExists = await findOrgTracking(input.trackingId, context.org.id);

    if (!trackingExists) {
      throw errors.NOT_FOUND({ message: "Tracking não encontrado" });
    }
    if (!(await canEditTracking(trackingExists.id, context.user.id, context.org.id))) throw errors.FORBIDDEN({ message: TRACKING_VIEW_ONLY_MESSAGE });

    const { trackingId, ...data } = input;
    const tracking = await updateTrackingRecord({
      actor: toTrackingActor(context.user),
      organizationId: trackingExists.organizationId,
      trackingId,
      data,
    });

    return {
      trackingName: tracking.name,
    };
  });
