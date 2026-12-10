import { base } from "@/app/middlewares/base";
import { requiredAuthMiddleware } from "@/app/middlewares/auth";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import prisma from "@/lib/prisma";
import { z } from "zod";
import { previewChecklist } from "../../lib/send-checklist";

export const getActionChecklistBroadcast = base
  .use(requiredAuthMiddleware)
  .use(requireOrgMiddleware)
  .input(z.object({ actionId: z.string() }))
  .handler(async ({ input, context, errors }) => {
    const preview = await previewChecklist({
      actionId: input.actionId,
      organizationId: context.org.id,
    });
    if (!preview) throw errors.NOT_FOUND({ message: "Card não encontrado" });

    const cardSettings = await prisma.actionChecklistBroadcast.findUnique({
      where: { actionId: input.actionId },
      select: { groupJid: true, groupName: true, audience: true },
    });
    const workspaceSettings =
      await prisma.workspaceChecklistBroadcast.findFirst({
        where: { workspace: { actions: { some: { id: input.actionId } } } },
        select: { instanceId: true },
      });

    return {
      instanceId: workspaceSettings?.instanceId ?? null,
      isInstanceReady: preview.isInstanceReady,
      target: preview.target
        ? {
            groupJid: preview.target.groupJid,
            groupName: preview.target.groupName,
            audience: preview.target.audience,
            isInherited: preview.target.isInherited,
          }
        : null,
      cardOverride: cardSettings?.groupJid
        ? {
            groupJid: cardSettings.groupJid,
            groupName: cardSettings.groupName,
            audience: cardSettings.audience,
          }
        : null,
      previewText: preview.message.text,
      summary: preview.message.summary,
      lastSentAt: preview.lastSentAt,
      lastSentTrigger: preview.lastSentTrigger,
    };
  });
