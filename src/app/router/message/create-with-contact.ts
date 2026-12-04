import { requiredAuthMiddleware } from "@/app/middlewares/auth";
import { requireConversationMemberMiddleware } from "@/app/middlewares/chat-access";
import { base } from "@/app/middlewares/base";
import {
  CreatedMessageProps,
  MessageStatus,
} from "@/features/tracking-chat/types";
import prisma from "@/lib/prisma";
import { pusherServer } from "@/lib/pusher";
import { MessageChannel } from "@/generated/prisma/enums";
import z from "zod";
import {
  attendLeadIfWaiting,
  updateConversationLastMessage,
  claimLeadForAttendant,
  logChatMessageSent,
  triggerFirstChatInteractionIfFirst,
} from "./utils";
import { chargeMessageOutbound } from "@/features/stars/lib/charge-message-outbound";
import {
  shouldSkipUazapiForConversation,
  markInstanceConnectionFailure,
} from "@/features/tracking-chat/lib/in-chat-mode";
import {
  mapOutboundError,
  resolveOutboundProviderOrBadRequest,
} from "@/features/tracking-chat/lib/providers";
import { v4 as uuidv4 } from "uuid";

export const createContactMessage = base
  .use(requiredAuthMiddleware)
  .route({
    method: "POST",
    path: "/message/create-contact",
    summary: "Create contact message",
  })
  .input(
    z.object({
      conversationId: z.string(),
      leadPhone: z.string(),
      /**
       * @deprecated Ignorado pelo servidor desde Fase 6 — provider
       * resolvido server-side via `resolveOutboundProviderOrBadRequest(trackingId)`.
       */
      token: z.string().nullish(),
      contactName: z.string().min(1),
      contactPhone: z.string().min(1),
      replyId: z.string().optional(),
      id: z.string().optional(),
    }),
  )
  .use(requireConversationMemberMiddleware)
  .handler(async ({ input, context }) => {
    try {
      const conversation = await prisma.conversation.findUnique({
        where: { id: input.conversationId },
        select: {
          channel: true,
          trackingId: true,
          tracking: { select: { organizationId: true } },
        },
      });

      const channel = conversation?.channel ?? MessageChannel.WHATSAPP;
      const organizationId = conversation?.tracking?.organizationId;

      // ── In-Chat Fallback ─────────────────────────────────────────────
      const inChatMode =
        channel === MessageChannel.WHATSAPP &&
        (await shouldSkipUazapiForConversation(input.conversationId));

      // Resolve provider ANTES de cobrar ★ (Fix #2).
      let resolvedWhatsapp: Awaited<ReturnType<typeof resolveOutboundProviderOrBadRequest>> | null = null;
      if (channel === MessageChannel.WHATSAPP && !inChatMode) {
        if (!conversation?.trackingId) {
          throw new Error(
            "Conversation sem trackingId — não é possível resolver provider.",
          );
        }
        resolvedWhatsapp = await resolveOutboundProviderOrBadRequest(conversation.trackingId);
      }

      if (organizationId) {
        await chargeMessageOutbound({
          organizationId,
          userId: context.user.id,
          trackingId: conversation?.trackingId,
          channel:
            channel === MessageChannel.INSTAGRAM
              ? "instagram"
              : channel === MessageChannel.FACEBOOK
                ? "facebook"
                : "whatsapp",
          mediaType: "contact",
        });
      }

      let messageid = uuidv4();
      if (!inChatMode) {
        // Provider já resolvido lá em cima — reusa.
        const resolved = resolvedWhatsapp!;
        try {
          const response = await resolved.provider.sendContact({
            kind: "contact",
            to: input.leadPhone,
            fullName: input.contactName,
            phoneNumber: input.contactPhone,
            replyToExternalMessageId: input.replyId,
          });
          messageid = response.externalMessageId;
        } catch (err: any) {
          if (resolved.providerId === "uazapi" && resolved.uazapiToken) {
            const msg = String(err?.message ?? "");
            const isLikelyBan =
              msg.includes("status 401") ||
              msg.includes("status 403") ||
              msg.includes("status 500") ||
              msg.toLowerCase().includes("invalid token") ||
              msg.toLowerCase().includes("timeout");
            if (isLikelyBan) {
              markInstanceConnectionFailure({
                apiKey: resolved.uazapiToken,
                source: "send_failure",
              }).catch(() => {});
            }
          }
          throw mapOutboundError(err);
        }
      }

      const message = await prisma.message.create({
        data: {
          conversationId: input.conversationId,
          body: input.contactName,
          messageId: messageid,
          fromMe: true,
          status: MessageStatus.SENT,
          quotedMessageId: input.id,
          mediaType: "contact",
          fileName: input.contactPhone,
          senderName: context.user.name,
          senderId: context.user.id,
          viaInChat: inChatMode,
        },
        select: {
          id: true,
          messageId: true,
          body: true,
          createdAt: true,
          fromMe: true,
          status: true,
          mediaUrl: true,
          mediaType: true,
          mediaCaption: true,
          mimetype: true,
          fileName: true,
          latitude: true,
          longitude: true,
          quotedMessageId: true,
          conversationId: true,
          senderId: true,
          senderName: true,
          conversation: {
            select: {
              id: true,
              lead: { select: { id: true, name: true } },
            },
          },
          quotedMessage: {
            include: {
              conversation: { include: { lead: true } },
            },
          },
        },
      });

      const messageCreated: CreatedMessageProps = {
        ...message,
        currentUserId: context.user.id,
      };
      await pusherServer.trigger(
        message.conversationId,
        "message:created",
        messageCreated,
      );

      await attendLeadIfWaiting(message.conversation.lead.id, context.user.id);
      await updateConversationLastMessage(message.conversationId, message.id, message.createdAt);
      await claimLeadForAttendant(message.conversation.lead.id, context.user.id);

      await triggerFirstChatInteractionIfFirst({
        conversationId: input.conversationId,
        leadId: message.conversation.lead.id,
      });

      await logChatMessageSent({
        organizationId,
        conversationId: input.conversationId,
        channel,
        user: {
          id: context.user.id,
          name: context.user.name,
          email: context.user.email,
          image: (context.user as any).image,
        },
        messageId: message.id,
        body: `${input.contactName} — ${input.contactPhone}`,
        mediaType: "contact" as any,
        leadId: message.conversation.lead.id,
        leadName: message.conversation.lead.name,
      });

      return {
        message: {
          id: message.id,
          body: message.body,
          createdAt: message.createdAt,
          fromMe: true,
          messageId: message.messageId,
          mediaUrl: null,
          status: message.status,
          mediaType: message.mediaType,
          fileName: message.fileName,
          quotedMessage: message.quotedMessage,
          senderName: message.senderName,
          conversation: {
            lead: {
              id: message.conversation.lead.id,
              name: message.conversation.lead.name,
            },
          },
        },
      };
    } catch (e) {
      console.log(e);
      throw e;
    }
  });
