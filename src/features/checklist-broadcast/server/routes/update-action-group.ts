import { base } from "@/app/middlewares/base";
import { requiredAuthMiddleware } from "@/app/middlewares/auth";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import prisma from "@/lib/prisma";
import { z } from "zod";
import { findOrgAction } from "../access";

// groupJid nulo devolve o card ao grupo padrão do quadro.
export const updateActionChecklistGroup = base
  .use(requiredAuthMiddleware)
  .use(requireOrgMiddleware)
  .input(
    z.object({
      actionId: z.string(),
      groupJid: z.string().nullable(),
      groupName: z.string().nullable(),
      audience: z.enum(["TEAM", "CLIENT"]).nullable(),
    }),
  )
  .handler(async ({ input, context, errors }) => {
    const action = await findOrgAction(input.actionId, context.org.id);
    if (!action) throw errors.NOT_FOUND({ message: "Card não encontrado" });

    const data = input.groupJid
      ? {
          groupJid: input.groupJid,
          groupName: input.groupName,
          audience: input.audience,
        }
      : { groupJid: null, groupName: null, audience: null };
    await prisma.actionChecklistBroadcast.upsert({
      where: { actionId: action.id },
      create: { actionId: action.id, ...data },
      update: data,
    });
    return { success: true };
  });
