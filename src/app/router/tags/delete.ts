import { requiredAuthMiddleware } from "@/app/middlewares/auth";
import { base } from "@/app/middlewares/base";
import { archiveTagRecord, toTrackingActor } from "@/features/trackings/server/tracking-commands";
import z from "zod";

/** Arquiva (soft delete): o histórico continua mostrando a tag. Apagar de vez é o `tag.purge`. */
export const deleteTag = base
  .use(requiredAuthMiddleware)
  .input(
    z.object({
      tagId: z.string(),
    }),
  )
  .handler(async ({ input, context }) => {
    return archiveTagRecord({ actor: toTrackingActor(context.user), tagId: input.tagId });
  });
