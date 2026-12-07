import { requiredAuthMiddleware } from "@/app/middlewares/auth";
import { base } from "@/app/middlewares/base";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import { findOrgTagGroup } from "@/features/trackings/server/tracking-org-scope";
import prisma from "@/lib/prisma";
import { z } from "zod";

/**
 * Deleta um grupo de tags. Tags filhas NÃO são apagadas — graças à FK
 * `onDelete: SetNull`, elas ficam com `tagGroupId = null` (= "Sem categoria").
 * UX: dialog de confirmação deve avisar "as N tags voltam pra Sem categoria".
 */
export const deleteTagGroup = base
  .use(requiredAuthMiddleware)
  .use(requireOrgMiddleware)
  .input(z.object({ id: z.string() }))
  .handler(async ({ input, context, errors }) => {
    const group = await findOrgTagGroup(input.id, context.org.id);
    if (!group) {
      throw errors.NOT_FOUND({ message: "Grupo não encontrado" });
    }

    await prisma.tagGroup.delete({ where: { id: input.id } });

    return {
      id: input.id,
      name: group.name,
      orphanedTagCount: group._count.tags,
    };
  });
