import { requiredAuthMiddleware } from "@/app/middlewares/auth";
import { base } from "@/app/middlewares/base";
import { toTrackingActor, updateTagRecord } from "@/features/trackings/server/tracking-commands";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import { findOrgTag, findOrgTagGroup } from "@/features/trackings/server/tracking-org-scope";
import { z } from "zod";

export const updateTag = base
  .use(requiredAuthMiddleware)
  .use(requireOrgMiddleware)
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
  .handler(async ({ input, context, errors }) => {
    if (!(await findOrgTag(input.tagId, context.org.id))) throw errors.NOT_FOUND();
    if (input.tagGroupId && !(await findOrgTagGroup(input.tagGroupId, context.org.id))) {
      throw errors.NOT_FOUND({ message: "Grupo não encontrado" });
    }
    return updateTagRecord({ actor: toTrackingActor(context.user), ...input });
  });
