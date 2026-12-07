import { requiredAuthMiddleware } from "@/app/middlewares/auth";
import { base } from "@/app/middlewares/base";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import { z } from "zod";
import { deleteNboxItemRecord } from "@/features/nbox/server/folder-item-commands";
import { runNboxCommand } from "./_rule-error";

export const deleteItem = base
  .use(requiredAuthMiddleware)
  .use(requireOrgMiddleware)
  .input(z.object({ itemId: z.string() }))
  .handler(async ({ input, context }) => {
    await runNboxCommand(() =>
      deleteNboxItemRecord({ organizationId: context.org.id, actor: context.user, itemId: input.itemId }),
    );
    return { ok: true };
  });
