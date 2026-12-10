import { base } from "@/app/middlewares/base";
import { requiredAuthMiddleware } from "@/app/middlewares/auth";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import prisma from "@/lib/prisma";
import { z } from "zod";
import { findOrgUazapiInstance, findOrgWorkspace } from "../access";

export const updateWorkspaceChecklistSettings = base
  .use(requiredAuthMiddleware)
  .use(requireOrgMiddleware)
  .input(
    z.object({
      workspaceId: z.string(),
      instanceId: z.string().nullable(),
      groupJid: z.string().nullable(),
      groupName: z.string().nullable(),
      audience: z.enum(["TEAM", "CLIENT"]),
      useAi: z.boolean(),
      dailyEnabled: z.boolean(),
      dailyTime: z
        .string()
        .regex(/^([01]\d|2[0-3]):00$/, "Escolha uma hora cheia"),
      dailyWeekdays: z.array(z.number().int().min(0).max(6)).max(7),
      dailyScope: z.enum(["ATTENTION", "PENDING"]),
      attentionWindowDays: z.number().int().min(0).max(14),
    }),
  )
  .handler(async ({ input, context, errors }) => {
    const { workspaceId, ...settings } = input;
    const workspace = await findOrgWorkspace(workspaceId, context.org.id);
    if (!workspace)
      throw errors.NOT_FOUND({ message: "Quadro não encontrado" });

    if (settings.instanceId) {
      const instance = await findOrgUazapiInstance(
        settings.instanceId,
        context.org.id,
      );
      if (!instance)
        throw errors.NOT_FOUND({
          message: "Número de WhatsApp não encontrado",
        });
    }
    if (settings.dailyEnabled && (!settings.instanceId || !settings.groupJid)) {
      throw errors.BAD_REQUEST({
        message:
          "Escolha o número e o grupo padrão antes de ligar o envio diário",
      });
    }

    const data = {
      ...settings,
      groupJid: settings.instanceId ? settings.groupJid : null,
      groupName: settings.instanceId ? settings.groupName : null,
      dailyWeekdays: [...new Set(settings.dailyWeekdays)].sort(),
    };
    await prisma.workspaceChecklistBroadcast.upsert({
      where: { workspaceId },
      create: { workspaceId, ...data },
      update: data,
    });
    return { success: true };
  });
