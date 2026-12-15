import { requiredAuthMiddleware } from "@/app/middlewares/auth";
import { requireConversationMemberMiddleware } from "@/app/middlewares/chat-access";
import { isCatalogPortalConversation } from "@/features/nerp-catalog/lib/order-channel";
import { base } from "@/app/middlewares/base";
import {
  CreatedMessageProps,
  MessageStatus,
} from "@/features/tracking-chat/types";
import { sendInstagramDm } from "@/http/meta/send-instagram-dm";
import {
  assertInstagramDirectWindowOpen,
  sendInstagramFromChat,
} from "@/features/tracking-chat/server/instagram/send-instagram-from-chat";
import type { InstagramMessageMetadata } from "@/features/tracking-chat/lib/instagram-message-metadata";
import { sendFacebookMessage } from "@/http/meta/send-facebook-message";
import prisma from "@/lib/prisma";
import { pusherServer } from "@/lib/pusher";
import { IntegrationPlatform, MessageChannel } from "@/generated/prisma/enums";
import z from "zod";
import { v4 as uuidv4 } from "uuid";
import {
  attendLeadIfWaiting,
  updateConversationLastMessage,
  claimLeadForAttendant,
  logChatMessageSent,
  triggerFirstChatInteractionIfFirst,
} from "./utils";
import {
  shouldSkipUazapiForConversation,
  markInstanceConnectionFailure,
} from "@/features/tracking-chat/lib/in-chat-mode";
import { chargeMessageOutbound } from "@/features/stars/lib/charge-message-outbound";
import {
  mapOutboundError,
  resolveOutboundProviderOrBadRequest,
} from "@/features/tracking-chat/lib/providers";

export const createTextMessage = base
  .use(requiredAuthMiddleware)
  .route({
    method: "POST",
    path: "/message/create",
    summary: "Create message",
  })
  .input(
    z.object({
      conversationId: z.string(),
      body: z.string(),
      /**
       * Opcional desde a spec 0072: conversa In-Chat (visitante do ASTRO CHAT,
       * página pública, pedido do catálogo) não sai por telefone, e o lead
       * anônimo do site nasce sem um. Exigir string aqui recusava a resposta
       * da equipe antes de o handler rodar. Fora do In-Chat o telefone
       * continua obrigatório — a checagem está no handler.
       */
      leadPhone: z.string().nullish(),
      /**
       * @deprecated Ignorado pelo servidor desde Fase 6 — provider
       * resolvido server-side via `resolveOutboundProviderOrBadRequest(trackingId)`.
       * Mantido opcional pra clients antigos.
       */
      token: z.string().nullish(),
      mediaUrl: z.string().optional(),
      replyId: z.string().optional(),
      replyIdInternal: z.string().optional(),
      id: z.string().optional(),
    }),
  )
  .use(requireConversationMemberMiddleware)
  .handler(async ({ input, context, errors }) => {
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
      const trackingId = conversation?.trackingId;

      // ── In-Chat Fallback ─────────────────────────────────────────────
      // Quando a instância está banida/offline (detectado pelo cron
      // `detect-whatsapp-ban`), a mensagem NÃO vai pra uazapi. Em vez
      // disso é salva com `viaInChat: true` e fica visível pro lead via
      // página pública `/whatsapp/[orgSlug]`. Aplica só pra channel
      // WHATSAPP (IG/FB não passam pela uazapi).
      // Pedido do catálogo NERP também responde pela página do pedido (/pedido/<token>).
      const inChatMode =
        channel === MessageChannel.WHATSAPP &&
        ((await shouldSkipUazapiForConversation(input.conversationId)) ||
          (await isCatalogPortalConversation(input.conversationId)));

      // ── Telefone do lead (spec 0072) ─────────────────────────────────
      // Só o In-Chat dispensa: ali a mensagem é gravada e o lead a lê na
      // página pública ou no widget do site. Em WhatsApp, Instagram e
      // Facebook o `leadPhone` é o destinatário — sem ele não há para onde
      // mandar, e o erro precisa dizer isso antes de cobrar ★.
      //
      // A checagem é por nulo/ausente, e não por vazio, de propósito: é
      // exatamente o que o schema antigo (`z.string()`) recusava. Fora do
      // In-Chat nada passa a ser aceito nem recusado além do que já era.
      if (!inChatMode && input.leadPhone == null) {
        throw errors.BAD_REQUEST({
          message: "Este lead não tem telefone cadastrado para receber a mensagem.",
          data: { code: "LEAD_WITHOUT_PHONE" } as never,
        });
      }
      const leadPhone = input.leadPhone ?? "";

      // ── Provider resolve ANTES do charge (Fix #2) ────────────────────
      // resolveOutboundProviderOrBadRequest pode lançar (instância deletada,
      // credenciais Meta incompletas, AES-GCM corrompido). Se chamarmos
      // chargeMessageOutbound antes, o cliente paga ★ e a mensagem nunca
      // sai — sem refund. Resolvendo primeiro, falha do resolver vira
      // erro pro caller sem custo. Para canais não-WhatsApp e In-Chat,
      // não passamos pelo resolver — charge mantém o lugar.
      let resolvedWhatsapp: Awaited<ReturnType<typeof resolveOutboundProviderOrBadRequest>> | null = null;
      if (channel === MessageChannel.WHATSAPP && !inChatMode) {
        if (!trackingId) {
          throw new Error(
            "Conversation sem trackingId — não é possível resolver provider.",
          );
        }
        resolvedWhatsapp = await resolveOutboundProviderOrBadRequest(trackingId);
      }

      // Instagram sem conta ativa nem integração antiga: recusa antes de cobrar (spec 0179, RF-4).
      if (channel === MessageChannel.INSTAGRAM && organizationId) {
        const [activeChannelCount, legacyIntegration] = await Promise.all([
          prisma.socialChannel.count({ where: { organizationId, provider: "INSTAGRAM", status: "ACTIVE" } }),
          prisma.platformIntegration.findFirst({
            where: { platform: IntegrationPlatform.INSTAGRAM, organizationId, isActive: true },
            select: { id: true },
          }),
        ]);
        if (activeChannelCount === 0 && !legacyIntegration) {
          throw errors.BAD_REQUEST({
            message: "Nenhuma conta do Instagram conectada consegue responder esta conversa. Confira em Satélites › Instagram.",
          });
        }
        await assertInstagramDirectWindowOpen({ conversationId: input.conversationId, quotedMessageInternalId: input.id });
      }

      // Cobra 1★ depois do resolve (pra WhatsApp não-InChat) ou direto
      // (IG/FB/InChat) — evita custo de API sem saldo.
      if (organizationId) {
        await chargeMessageOutbound({
          organizationId,
          userId: context.user.id,
          trackingId: trackingId,
          channel:
            channel === MessageChannel.INSTAGRAM
              ? "instagram"
              : channel === MessageChannel.FACEBOOK
                ? "facebook"
                : "whatsapp",
          mediaType: "text",
        });
      }

      let externalMessageId = uuidv4();
      let instagramMetadata: InstagramMessageMetadata | null = null;

      const instagramSent =
        channel === MessageChannel.INSTAGRAM && organizationId
          ? await sendInstagramFromChat({
              organizationId,
              conversationId: input.conversationId,
              leadPhone,
              text: input.body,
              quotedMessageInternalId: input.id,
            })
          : null;

      if (instagramSent) {
        externalMessageId = instagramSent.externalMessageId;
        instagramMetadata = instagramSent.metadata;
      } else if (channel === MessageChannel.INSTAGRAM) {
        const integration = await prisma.platformIntegration.findFirst({
          where: {
            platform: IntegrationPlatform.INSTAGRAM,
            organizationId,
            isActive: true,
          },
        });
        const config = integration?.config as Record<string, string> | null;
        // Sem conta que envie, a mensagem não pode ser gravada como enviada (spec 0179, RF-4).
        if (!config?.access_token) {
          throw errors.BAD_REQUEST({
            message: "Nenhuma conta do Instagram conectada consegue responder esta conversa. Confira em Satélites › Instagram.",
          });
        }
        const result = await sendInstagramDm({
          accessToken: config.access_token,
          recipientId: leadPhone,
          text: input.body,
        });
        if (result?.message_id) externalMessageId = result.message_id;
      } else if (channel === MessageChannel.FACEBOOK) {
        const integration = await prisma.platformIntegration.findFirst({
          where: {
            platform: IntegrationPlatform.META,
            organizationId,
            isActive: true,
          },
        });
        const config = integration?.config as Record<string, string> | null;
        if (config?.page_access_token && config?.page_id) {
          const result = await sendFacebookMessage({
            pageId: config.page_id,
            pageAccessToken: config.page_access_token,
            recipientId: leadPhone,
            text: input.body,
          });
          if (result?.message_id) externalMessageId = result.message_id;
        }
      } else if (inChatMode) {
        // Pula a uazapi — em modo In-Chat o lead vê via página pública.
        // `externalMessageId` fica como `uuidv4()` (gerado acima), o que
        // é OK porque In-Chat não precisa de tracking external.
      } else {
        // ── Provider dispatch (Fase 6) ─────────────────────────────────
        // Provider já resolvido lá em cima (antes do charge). Reusamos
        // `resolvedWhatsapp` em vez de chamar de novo — `input.token`
        // segue no schema por backward compat mas é ignorado.
        const resolved = resolvedWhatsapp!;
        try {
          const response = await resolved.provider.sendText({
            kind: "text",
            to: leadPhone,
            body: input.body,
            replyToExternalMessageId: input.replyId,
          });
          externalMessageId = response.externalMessageId;
        } catch (err: any) {
          const msg = String(err?.message ?? "");
          // ── Uazapi-only: detecção lazy de ban + In-Chat trigger ────
          // Meta não bana o número, então só rodamos esse branch quando
          // o provider ativo é Uazapi. `uazapiToken` vem do resolver.
          if (resolved.providerId === "uazapi" && resolved.uazapiToken) {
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
            const isWhatsappDown =
              msg.includes("session is not reconnectable") ||
              msg.includes("status 503") ||
              msg.toLowerCase().includes("whatsapp disconnected");
            if (isWhatsappDown) {
              throw errors.BAD_REQUEST({
                message: "WHATSAPP_DISCONNECTED",
                data: {
                  code: "WHATSAPP_DISCONNECTED",
                  detail:
                    "A sessão do WhatsApp caiu. Reconecte a instância em Configurações → Instâncias → Gerar novo QR.",
                  originalMessage: msg,
                } as never,
              });
            }
          }
          throw mapOutboundError(err);
        }
      }

      // Kept for backwards compat — WhatsApp path used response.messageid above
      const messageid = externalMessageId;

      const message = await prisma.message.create({
        data: {
          conversationId: input.conversationId,
          body: input.body,
          messageId: messageid,
          fromMe: true,
          status: MessageStatus.SENT,
          quotedMessageId: input.id,
          mimetype: input.mediaUrl ? "image/jpeg" : null,
          senderName: context.user.name,
          senderId: context.user.id,
          // Marca a origem da mensagem — In-Chat (página pública) ou
          // WhatsApp normal. Visível em Insights e ajuda no debug.
          viaInChat: inChatMode,
          ...(instagramMetadata && { metadata: { instagram: instagramMetadata } }),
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
          quotedMessageId: true,
          conversationId: true,
          senderId: true,
          senderName: true,
          metadata: true,
          conversation: {
            select: {
              id: true,
              lead: {
                select: {
                  id: true,
                  name: true,
                },
              },
            },
          },
          quotedMessage: {
            include: {
              conversation: {
                include: {
                  lead: true,
                },
              },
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

      // Trigger gamification/attendance logic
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
        body: input.body,
        mediaType: "text",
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
