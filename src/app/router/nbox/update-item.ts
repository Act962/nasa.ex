import { requiredAuthMiddleware } from "@/app/middlewares/auth";
import { base } from "@/app/middlewares/base";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import { z } from "zod";
import { updateNboxItemRecord } from "@/features/nbox/server/folder-item-commands";
import { runNboxCommand } from "./_rule-error";

export const updateItem = base
  .use(requiredAuthMiddleware)
  .use(requireOrgMiddleware)
  .input(z.object({
    itemId: z.string(),
    name: z.string().min(1).max(255).optional(),
    description: z.string().optional(),
    folderId: z.string().nullable().optional(),
    tags: z.array(z.string()).optional(),
  }))
  .handler(async ({ input, context }) => {
    const item = await runNboxCommand(() =>
      updateNboxItemRecord({ organizationId: context.org.id, actor: context.user, ...input }),
    );
    return { item };
  });
