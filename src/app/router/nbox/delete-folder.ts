import { requiredAuthMiddleware } from "@/app/middlewares/auth";
import { base } from "@/app/middlewares/base";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import { z } from "zod";
import { deleteNboxFolderRecord } from "@/features/nbox/server/folder-item-commands";
import { runNboxCommand } from "./_rule-error";

export const deleteFolder = base
  .use(requiredAuthMiddleware)
  .use(requireOrgMiddleware)
  .input(z.object({ folderId: z.string() }))
  .handler(async ({ input, context }) => {
    await runNboxCommand(() =>
      deleteNboxFolderRecord({ organizationId: context.org.id, actor: context.user, folderId: input.folderId }),
    );
    return { ok: true };
  });
