import { randomUUID } from "node:crypto";
import { requiredAuthMiddleware } from "@/app/middlewares/auth";
import { base } from "@/app/middlewares/base";
import {
  conversationFiltersScopeKeySchema,
  hasSavedFilters,
  savedConversationFiltersSchema,
} from "@/features/tracking-chat/lib/saved-conversation-filters";
import prisma from "@/lib/prisma";
import { z } from "zod";

/**
 * Salva os filtros de um funil para a pessoa logada (spec 0191). Sem filtro nenhum, apaga a entrada.
 * SQL direto para trocar só a chave do funil: ler e regravar o JSON inteiro perderia o que outra aba salvou.
 */
export const saveConversationFilters = base
  .use(requiredAuthMiddleware)
  .input(
    z.object({
      scopeKey: conversationFiltersScopeKeySchema,
      filters: savedConversationFiltersSchema,
    }),
  )
  .output(z.object({ success: z.boolean() }))
  .handler(async ({ context, input }) => {
    const entry = JSON.stringify(
      hasSavedFilters(input.filters) ? { [input.scopeKey]: input.filters } : {},
    );
    await prisma.$executeRaw`
      INSERT INTO user_chat_preferences (id, user_id, conversation_filters, updated_at)
      VALUES (${randomUUID()}, ${context.user.id}, ${entry}::jsonb, NOW())
      ON CONFLICT (user_id) DO UPDATE SET
        conversation_filters =
          (COALESCE(user_chat_preferences.conversation_filters, '{}'::jsonb) - ${input.scopeKey}::text) || ${entry}::jsonb,
        updated_at = NOW()
    `;
    return { success: true };
  });
