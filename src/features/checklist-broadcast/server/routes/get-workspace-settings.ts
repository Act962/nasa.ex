import { base } from "@/app/middlewares/base";
import { requiredAuthMiddleware } from "@/app/middlewares/auth";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import prisma from "@/lib/prisma";
import { z } from "zod";
import { findOrgWorkspace } from "../access";

export const getWorkspaceChecklistSettings = base
  .use(requiredAuthMiddleware)
  .use(requireOrgMiddleware)
  .input(z.object({ workspaceId: z.string() }))
  .handler(async ({ input, context, errors }) => {
    const workspace = await findOrgWorkspace(input.workspaceId, context.org.id);
    if (!workspace)
      throw errors.NOT_FOUND({ message: "Quadro não encontrado" });

    const settings = await prisma.workspaceChecklistBroadcast.findUnique({
      where: { workspaceId: workspace.id },
      include: {
        instance: { select: { id: true, status: true, provider: true } },
      },
    });

    return {
      instanceId: settings?.instanceId ?? null,
      isInstanceConnected: settings?.instance?.status === "CONNECTED",
      groupJid: settings?.groupJid ?? null,
      groupName: settings?.groupName ?? null,
      audience: settings?.audience ?? "TEAM",
      useAi: settings?.useAi ?? true,
      dailyEnabled: settings?.dailyEnabled ?? false,
      dailyTime: settings?.dailyTime ?? "08:00",
      dailyWeekdays: settings?.dailyWeekdays ?? [1, 2, 3, 4, 5],
      dailyScope: settings?.dailyScope ?? "ATTENTION",
      attentionWindowDays: settings?.attentionWindowDays ?? 2,
    };
  });
