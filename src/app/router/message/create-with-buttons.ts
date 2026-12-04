import { OFFICIAL_ONLY_MESSAGE, isButtonsOfficialOnly } from "@/features/tracking-chat/lib/numbered-menu";
import { requiredAuthMiddleware } from "@/app/middlewares/auth";
import { requireConversationMemberMiddleware } from "@/app/middlewares/chat-access";
import { base } from "@/app/middlewares/base";
import { CreatedMessageProps, MessageStatus } from "@/features/tracking-chat/types";
import { markInstanceConnectionFailure } from "@/features/tracking-chat/lib/in-chat-mode";
import { sendButtons, sendList } from "@/http/uazapi/send-menu";
import prisma from "@/lib/prisma";
import { pusherServer } from "@/lib/pusher";
import { ORPCError } from "@orpc/server";
import z from "zod";
import { v4 as uuidv4 } from "uuid";
import { recordHumanReply, triggerFirstChatInteractionIfFirst } from "./utils";
import { chargeMessageOutbound } from "@/features/stars/lib/charge-message-outbound";
import { MessageChannel, WhatsAppProvider } from "@/generated/prisma/enums";
import {
  MetaFeatureUnsupportedError,
  resolveOutboundProviderOrBadRequest,
} from "@/features/tracking-chat/lib/providers";

const buttonSchema = z.object({
  text: z.string().min(1).max(20),
  id: z.string().min(1).max(256),
  // tagId opcional: ao clicar no botão, o webhook aplica a tag ao lead
  // (buttonTagMap = buttonId→tagId).
  tagId: z.string().optional(),
});

const listRowSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1).max(24),
  description: z.string().max(72).optional(),
  // tagId opcional: idem botões — aplica a tag quando o lead seleciona a linha.
  tagId: z.string().optional(),
});

const listSectionSchema = z.object({
  title: z.string().max(24).optional(),
  rows: z.array(listRowSchema).min(1).max(10),
});

export const createButtonsMessage = base
  .use(requiredAuthMiddleware)
  .route({ method: "POST", summary: "Send interactive buttons/list message" })
  .input(
    z.discriminatedUnion("type", [
      z.object({
        type: z.literal("buttons"),
        conversationId: z.string(),
        leadPhone: z.string(),
        /**
         * @deprecated Ignorado pelo servidor — credenciais Uazapi são
         * resolvidas via `resolveOutboundProviderOrBadRequest(trackingId)`.
         */
        token: z.string().nullish(),
        /** @deprecated Idem. */
        baseUrl: z.string().optional(),
        text: z.string().min(1).max(1024),
        footer: z.string().max(60).optional(),
        buttons: z.array(buttonSchema).min(1).max(3),
      }),
      z.object({
        type: z.literal("list"),
        conversationId: z.string(),
        leadPhone: z.string(),
        token: z.string().nullish(),
        baseUrl: z.string().optional(),
        text: z.string().min(1).max(4096),
        footer: z.string().max(60).optional(),
        button: z.string().min(1).max(20),
        sections: z.array(listSectionSchema).min(1).max(10),
      }),
    ]),
  )
  .use(requireConversationMemberMiddleware)
  .handler(async ({ input, context, errors }) => {
    // ── Gate Meta unsupported (Fase 6) ───────────────────────────────────
    // Meta Cloud API exige template HSM aprovado pra botões interativos.
    // Aqui mandamos sempre via Uazapi `sendButtons/sendList` — então se o
    // tracking estiver em META_CLOUD recusamos antes da cobrança em ★.
    const conv = await prisma.conversation.findUnique({
      where: { id: input.conversationId },
      select: {
        channel: true,
        trackingId: true,
        tracking: { select: { organizationId: true } },
      },
    });
    if (!conv?.trackingId) {
      throw new ORPCError("BAD_REQUEST", {
        message: "Conversation sem trackingId — não é possível enviar.",
      });
    }
    const instance = await prisma.whatsAppInstance.findUnique({
      where: { trackingId: conv.trackingId },
      select: { provider: true },
    });
    if (instance?.provider === WhatsAppProvider.META_CLOUD) {
      const err = new MetaFeatureUnsupportedError("buttons");
      throw errors.BAD_REQUEST({
        message: err.message,
        data: { code: err.code, feature: err.feature } as never,
      });
    }

    // Botões e listas só em número com API oficial (spec 0095). O painel some da tela, mas a recusa é
    // aqui: esconder o botão não é proteção. (Este envio manual só existe para número não oficial.)
    if (isButtonsOfficialOnly()) {
      throw errors.BAD_REQUEST({ message: OFFICIAL_ONLY_MESSAGE });
    }

    // ── Resolve provider ANTES de cobrar ★ (Fix #2 + #7) ────────────────
    // Mesmo padrão dos outros handlers: o resolver pode lançar (instância
    // deletada, credenciais inválidas), então cobrar depois evita custo
    // sem envio. `input.token`/`input.baseUrl` mantidos por backward
    // compat mas ignorados — source of truth é o banco.
    const resolved = await resolveOutboundProviderOrBadRequest(conv.trackingId);
    if (resolved.providerId !== "uazapi" || !resolved.uazapiToken) {
      // Defesa: o gate META_CLOUD acima já garantiu Uazapi, mas se um
      // provider futuro chegar aqui sem suportar buttons, recusamos.
      const err = new MetaFeatureUnsupportedError("buttons");
      throw errors.BAD_REQUEST({
        message: err.message,
        data: { code: err.code, feature: err.feature } as never,
      });
    }
    const uazapiToken = resolved.uazapiToken;
    const uazapiBaseUrl = resolved.uazapiBaseUrl;

    // Cobra 1★ depois do resolve — evita custo de API sem saldo.
    if (conv?.tracking?.organizationId) {
      await chargeMessageOutbound({
        organizationId: conv.tracking.organizationId,
        userId: context.user.id,
        trackingId: conv?.trackingId,
        channel:
          conv.channel === MessageChannel.INSTAGRAM
            ? "instagram"
            : conv.channel === MessageChannel.FACEBOOK
              ? "facebook"
              : "whatsapp",
        mediaType: "buttons",
      });
    }

    let externalMessageId = uuidv4();

    // Constrói o texto resumido para salvar no DB
    let bodyText: string;

    // Detecção de ban Uazapi (Fix #7) — simétrica aos outros handlers.
    // Falha de auth/timeout/server-error indica número banido ou sessão
    // caída; ativa contador do In-Chat fallback automaticamente.
    const detectAndMarkBan = (err: any) => {
      const msg = String(err?.message ?? "");
      const isLikelyBan =
        msg.includes("status 401") ||
        msg.includes("status 403") ||
        msg.includes("status 500") ||
        msg.toLowerCase().includes("invalid token") ||
        msg.toLowerCase().includes("timeout");
      if (isLikelyBan) {
        markInstanceConnectionFailure({
          apiKey: uazapiToken,
          source: "send_failure",
        }).catch(() => {});
      }
    };

    if (input.type === "buttons") {
      try {
        const r = await sendButtons(
          uazapiToken,
          {
            number: input.leadPhone,
            text: input.text,
            footer: input.footer,
            buttons: input.buttons,
            readchat: true,
            readmessages: true,
          },
          uazapiBaseUrl,
        );
        if (r?.messageid) externalMessageId = r.messageid;
      } catch (err: any) {
        detectAndMarkBan(err);
        throw new ORPCError("BAD_REQUEST", {
          message: `UAZAPI: ${err?.message ?? "Erro ao enviar botões"}`,
        });
      }

      const btnList = input.buttons.map((b) => `• ${b.text}`).join("\n");
      bodyText = `${input.text}\n\n[Botões]\n${btnList}`;
    } else {
      try {
        const r = await sendList(
          uazapiToken,
          {
            number: input.leadPhone,
            text: input.text,
            footer: input.footer,
            button: input.button,
            sections: input.sections,
            readchat: true,
            readmessages: true,
          },
          uazapiBaseUrl,
        );
        if (r?.messageid) externalMessageId = r.messageid;
      } catch (err: any) {
        detectAndMarkBan(err);
        throw new ORPCError("BAD_REQUEST", {
          message: `UAZAPI: ${err?.message ?? "Erro ao enviar lista"}`,
        });
      }

      const rowList = input.sections
        .flatMap((s) => s.rows)
        .map((r) => `• ${r.title}`)
        .join("\n");
      bodyText = `${input.text}\n\n[Lista: ${input.button}]\n${rowList}`;
    }

    // buttonTagMap (buttonId/rowId → tagId) — grava no metadata pra o webhook
    // aplicar a tag quando o lead clicar num botão/linha com tag associada.
    const buttonTagMap: Record<string, string> = {};
    if (input.type === "buttons") {
      for (const button of input.buttons) {
        if (button.id && button.tagId) {
          buttonTagMap[button.id] = button.tagId;
        }
      }
    } else {
      for (const section of input.sections) {
        for (const row of section.rows) {
          if (row.id && row.tagId) {
            buttonTagMap[row.id] = row.tagId;
          }
        }
      }
    }
    const hasTagMap = Object.keys(buttonTagMap).length > 0;

    const message = await prisma.message.create({
      data: {
        conversationId: input.conversationId,
        body: bodyText,
        messageId: externalMessageId,
        fromMe: true,
        status: MessageStatus.SENT,
        senderName: context.user.name,
        senderId: context.user.id,
        ...(hasTagMap ? { metadata: { buttonTagMap } } : {}),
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
        conversation: {
          select: {
            id: true,
            lead: { select: { id: true, name: true } },
          },
        },
        quotedMessage: {
          include: { conversation: { include: { lead: true } } },
        },
      },
    });

    const messageCreated: CreatedMessageProps = {
      ...message,
      currentUserId: context.user.id,
    };

    await pusherServer.trigger(message.conversationId, "message:created", messageCreated);

    // Menu enviado à mão é resposta humana, mas não toma o lead nem pausa a IA (spec 0113, RF-4).
    await recordHumanReply(message.conversation.lead.id, { userId: context.user.id, isConversationReply: true }).catch(
      (error: unknown) => console.warn("[createWithButtons] record human reply failed", error),
    );

    await triggerFirstChatInteractionIfFirst({
      conversationId: input.conversationId,
      leadId: message.conversation.lead.id,
    });

    return { message };
  });
