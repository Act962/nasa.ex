import { base } from "@/app/middlewares/base";
import { requiredAuthMiddleware } from "../../middlewares/auth";
import prisma from "@/lib/prisma";
import { z } from "zod";
import { updateStatusRecord } from "@/features/trackings/server/tracking-commands";

export const updateStatus = base
  .use(requiredAuthMiddleware)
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
  .handler(async ({ input, errors }) => {
    const statusExists = await prisma.status.findUnique({
      where: { id: input.statusId },
      select: { id: true },
    });

    if (!statusExists) {
      throw errors.NOT_FOUND;
    }

    const status = await updateStatusRecord(input);

    return {
      trackingId: status.trackingId,
      statusName: status.name,
    };
  });
