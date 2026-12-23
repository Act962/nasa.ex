import { requiredAuthMiddleware } from "@/app/middlewares/auth";
import { base } from "@/app/middlewares/base";
import {
  parseSavedConversationFilters,
  savedConversationFiltersSchema,
} from "@/features/tracking-chat/lib/saved-conversation-filters";
import prisma from "@/lib/prisma";
import { z } from "zod";

/** Filtros da lista de conversas da pessoa logada, por funil (spec 0191). */
export const getConversationFilters = base
  .use(requiredAuthMiddleware)
  .input(z.void())
  .output(z.record(z.string(), savedConversationFiltersSchema))
  .handler(async ({ context }) => {
    const preferences = await prisma.userChatPreferences.findUnique({
      where: { userId: context.user.id },
      select: { conversationFilters: true },
    });
    return parseSavedConversationFilters(preferences?.conversationFilters);
  });
