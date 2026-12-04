import { requiredAuthMiddleware } from "@/app/middlewares/auth";
import { base } from "@/app/middlewares/base";
import { toTrackingActor, updateTagRecord } from "@/features/trackings/server/tracking-commands";
import { z } from "zod";

export const updateTag = base
  .use(requiredAuthMiddleware)
  .input(
    z.object({
      tagId: z.string(),
      name: z.string(),
      color: z.string(),
      description: z.string().trim().nullable().optional(),
      /** Mover tag pra um grupo (id) ou tirá-la (null = "Sem categoria"). */
      tagGroupId: z.string().nullable().optional(),
      /** Restaura tag arquivada; com true, ignora os outros campos. */
      restore: z.boolean().optional(),
    }),
  )
  .handler(async ({ input, context }) => {
    return updateTagRecord({ actor: toTrackingActor(context.user), ...input });
  });
