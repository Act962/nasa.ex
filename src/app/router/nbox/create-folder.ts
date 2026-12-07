import { requiredAuthMiddleware } from "@/app/middlewares/auth";
import { base } from "@/app/middlewares/base";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import { z } from "zod";
import { createNboxFolderRecord } from "@/features/nbox/server/folder-item-commands";
import { runNboxCommand } from "./_rule-error";

export const createFolder = base
  .use(requiredAuthMiddleware)
  .use(requireOrgMiddleware)
  .input(z.object({
    name: z.string().min(1).max(100),
    parentId: z.string().optional(),
    color: z.string().optional(),
  }))
  .handler(async ({ input, context }) => {
    const folder = await runNboxCommand(() =>
      createNboxFolderRecord({ organizationId: context.org.id, actor: context.user, ...input }),
    );
    return { folder };
  });
