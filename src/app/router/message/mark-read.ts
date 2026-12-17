import { isOrganizationMember } from "@/features/tracking-chat/server/conversation-access";
import { requiredAuthMiddleware } from "@/app/middlewares/auth";
import { base } from "@/app/middlewares/base";
import { MessageStatus } from "@/features/tracking-chat/types";
import prisma from "@/lib/prisma";
import { markInboundReadOnWhatsapp } from "@/features/tracking-chat/lib/providers/mark-inbound-read";
import z from "zod";

export const markReadMessageHandler = base
  .use(requiredAuthMiddleware)
  .route({
    method: "POST",
    path: "/message/mark-read",
    summary: "Mark messages as read",
  })
  .input(
    z.object({
      conversationId: z.string(),
      /** @deprecated Não usado — mark-read é só update local no banco. */
      remoteJid: z.string().nullish(),
      /** @deprecated Não usado — mark-read não chama Uazapi. */
      token: z.string().nullish(),
    }),
  )
  .handler(async ({ input, context, errors }) => {
    const conversation = await prisma.conversation.findUnique({
      where: { id: input.conversationId },
      select: { trackingId: true, channel: true, tracking: { select: { organizationId: true } } },
    });

    if (!conversation) {
      throw errors.NOT_FOUND({ message: "Conversa não encontrada" });
    }

    // Sem o escopo de org qualquer usuário autenticado marcava como lidas as
    // mensagens de uma conversa de outra empresa passando o `conversationId`.
    if (!(await isOrganizationMember(conversation.tracking.organizationId, context.user.id))) {
      throw errors.FORBIDDEN({ message: "Sem permissão" });
    }

    const latestUnseenInbound = await prisma.message.findFirst({
      where: { conversationId: input.conversationId, fromMe: false, seen: false },
      orderBy: { createdAt: "desc" },
      select: { messageId: true },
    });

    await prisma.message.updateMany({
      where: {
        conversationId: input.conversationId,
        fromMe: false,
        seen: false,
      },
      data: {
        seen: true,
        status: MessageStatus.SEEN,
      },
    });

    // Visto azul para o cliente quando alguém da equipe abre a conversa (só no número oficial). Não espera a Meta.
    if (latestUnseenInbound && conversation.channel === "WHATSAPP") {
      void markInboundReadOnWhatsapp({
        trackingId: conversation.trackingId,
        externalMessageId: latestUnseenInbound.messageId,
      });
    }

    return { success: true };
  });
