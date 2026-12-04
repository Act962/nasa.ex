import { base } from "@/app/middlewares/base";
import { requiredAuthMiddleware } from "../../middlewares/auth";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import prisma from "@/lib/prisma";
import { findOrgReason } from "@/features/trackings/server/tracking-org-scope";
import { z } from "zod";

export const updateReason = base
  .use(requiredAuthMiddleware)
  .use(requireOrgMiddleware)
  .input(
    z.object({
      id: z.string(),
      name: z.string(),
      type: z.enum(["WIN", "LOSS"]).optional(),
    })
  )
  .output(
    z.object({
      reasonId: z.string(),
    })
  )
  .handler(async ({ input, context, errors }) => {
    const reasonExists = await findOrgReason(input.id, context.org.id);

    if (!reasonExists) {
      throw errors.NOT_FOUND();
    }

    const reason = await prisma.winLossReason.update({
      where: {
        id: input.id,
      },
      data: {
        name: input.name,
        type: input.type,
      },
    });

    return {
      reasonId: reason.id,
    };
  });
