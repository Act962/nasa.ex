import { requiredAuthMiddleware } from "@/app/middlewares/auth";
import { base } from "@/app/middlewares/base";
import { archiveTagRecord, toTrackingActor } from "@/features/trackings/server/tracking-commands";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import { findOrgTag } from "@/features/trackings/server/tracking-org-scope";
import z from "zod";

/** Arquiva (soft delete): o histórico continua mostrando a tag. Apagar de vez é o `tag.purge`. */
export const deleteTag = base
  .use(requiredAuthMiddleware)
  .use(requireOrgMiddleware)
  .input(
    z.object({
      tagId: z.string(),
    }),
  )
  .handler(async ({ input, context, errors }) => {
    if (!(await findOrgTag(input.tagId, context.org.id))) throw errors.NOT_FOUND();
    return archiveTagRecord({ actor: toTrackingActor(context.user), tagId: input.tagId });
  });
