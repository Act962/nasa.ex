import { resolveAiFor } from "@/features/ia/server/resolve-ai-for";
import { recordAiUsage } from "@/features/ia/server/record-ai-usage";
import {
  CONVERSATION_SUMMARY_MESSAGE_LIMIT,
  buildConversationSummarySystem,
  buildConversationTranscript,
  chargeConversationSummary,
} from "@/features/ia/server/conversation-summary";
import { requiredAuthMiddleware } from "@/app/middlewares/auth";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import { base } from "@/app/middlewares/base";
import prisma from "@/lib/prisma";
import { z } from "zod";
import { streamText } from "ai";
import { streamToEventIterator } from "@orpc/client";

export const generateConversationSummary = base
  .use(requiredAuthMiddleware)
  .use(requireOrgMiddleware)
  .route({
    method: "GET",
    path: "/ai/conversation/summary",
    summary: "Generate conversation summary",
    tags: ["AI"],
  })
  .input(
    z.object({
      conversationId: z.string(),
      dateInit: z.string(),
      dateEnd: z.string(),
    }),
  )
  .handler(async ({ input, context, errors }) => {
    const { conversationId, dateInit, dateEnd } = input;

    // Cobra 2★ antes de chamar Gemini.
    const charge = await chargeConversationSummary(context.org.id, context.user.id);
    if (!charge.success) {
      throw errors.BAD_REQUEST({
        message: "Saldo de STARs insuficiente pra resumir a conversa com IA (2★).",
        data: { code: "INSUFFICIENT_STARS" },
      });
    }

    const conversation = await prisma.conversation.findFirst({
      where: {
        id: conversationId,
        tracking: { organizationId: context.org.id },
      },
      include: {
        tracking: { select: { organizationId: true } },
        messages: {
          take: CONVERSATION_SUMMARY_MESSAGE_LIMIT,
          where: {
            createdAt: {
              gte: new Date(dateInit),
              lte: new Date(dateEnd),
            },
          },
          orderBy: {
            createdAt: "asc",
          },
        },
      },
    });

    if (!conversation) {
      throw errors.NOT_FOUND({
        message: "Conversation not found",
      });
    }

    const system = await buildConversationSummarySystem(conversation.tracking?.organizationId ?? context.org.id);

    const resolvedAi = await resolveAiFor({ resourceId: "chat.assist", organizationId: context.org.id, provider: "google", modelId: "gemini-2.5-flash" });
    const result = streamText({
      model: resolvedAi.model,
      system,
      messages: [
        {
          role: "user",
          content: `Analise a conversa abaixo e gere o resumo solicitado:\n\n${buildConversationTranscript(conversation.messages)}`,
        },
      ],
      temperature: 0.2,
      experimental_telemetry: { isEnabled: true, functionId: "generate-conversation-summary" },
      onFinish: ({ usage }) =>
        recordAiUsage({ resourceId: "chat.assist", feature: "chat.summary", organizationId: context.org.id, userId: context.user.id, provider: resolvedAi.provider, modelId: resolvedAi.modelId, keySource: resolvedAi.keySource, usage, starsCharged: charge.cost }),
    });

    return streamToEventIterator(result.toUIMessageStream());
  });
