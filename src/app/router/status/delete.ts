import { requiredAuthMiddleware } from "@/app/middlewares/auth";
import { base } from "@/app/middlewares/base";
import { deleteStatusRecord, toTrackingActor } from "@/features/trackings/server/tracking-commands";
import { z } from "zod";

export const deleteStatus = base
  .use(requiredAuthMiddleware)
  .input(
    z.object({
      statusId: z.string(),
    }),
  )
  .handler(async ({ input, context }) => {
    return deleteStatusRecord({ actor: toTrackingActor(context.user), statusId: input.statusId });
  });
