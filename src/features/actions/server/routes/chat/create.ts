import { base } from "@/app/middlewares/base";
import { requiredAuthMiddleware } from "@/app/middlewares/auth";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import z from "zod";
import { assertActionAccess } from "./_helpers";
import { postActionChatMessage } from "../../lib/action-chat-commands";

export const createActionChatMessage = base
  .use(requiredAuthMiddleware)
  .use(requireOrgMiddleware)
  .route({
    method: "POST",
    path: "/action/chat/create",
    summary: "Create text chat message",
  })
  .input(
    z.object({
      actionId: z.string(),
      body: z.string().min(1),
      quotedMessageId: z.string().optional(),
    }),
  )
  .handler(async ({ input, context, errors }) => {
    const { hasAccess, action, participantUserIds } = await assertActionAccess(
      input.actionId,
      context.user.id,
      context.org,
    );
    if (!hasAccess || !action)
      throw errors.FORBIDDEN({ message: "Sem acesso ao chat" });

    const message = await postActionChatMessage({
      organizationId: context.org.id,
      actor: {
        id: context.user.id,
        name: context.user.name ?? null,
        email: context.user.email ?? null,
        image: context.user.image ?? null,
      },
      action,
      participantUserIds,
      body: input.body,
      quotedMessageId: input.quotedMessageId,
    });

    return { message };
  });
