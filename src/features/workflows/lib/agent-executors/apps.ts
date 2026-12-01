/**
 * Executors que conectam o agente IA às features NASA + WhatsApp + IA.
 *
 *  - CHECK_PAYMENT  — consulta status de pagamento (Stripe via StarsPayment,
 *                     Asaas via metadata, NasaRouteEnrollment). Devolve
 *                     `paid` / `pending` / `failed` no contexto.
 *
 *  - SEND_VOICE     — gera áudio TTS via OpenAI Audio API e envia via
 *                     uazapi como "ptt" (push-to-talk). Voz natural.
 *
 *  - SEND_MEDIA     — envia imagem/vídeo/áudio/documento WhatsApp via
 *                     uazapi /send/media. Interpolação de texto + URL.
 */
import { recordAiUsage } from "@/features/ia/server/record-ai-usage";
import { DEFAULT_REPLY_TIMEOUT_MINUTES, RESUME_BY_BUTTON_REPLY, isMetaInteractiveOn } from "../button-reply-flow";
import { CONSENT_TYPE, FORM_CHAT_TYPE } from "../conversation-steps";
import { GROUP_MESSAGE_TYPE } from "../group-message";
import { runGroupMessageStep } from "./group-message";
import "server-only";
import OpenAI from "openai";
import { platformKeyFor } from "@/features/ia/lib/router/platform-ai-settings";
import { NonRetriableError } from "inngest";
import prisma from "@/lib/prisma";
import { sendMedia } from "@/http/uazapi/send-media";
import type { CanonicalMediaKind } from "@/features/tracking-chat/lib/providers";
import {
  assertFreeFormWindowOpenForLead,
  isFreeFormWindowClosedForLead,
  requireUazapiCredentials,
  resolveWorkflowProvider,
  sendWithWorkflowErrors,
  VOICE_UNSUPPORTED_MESSAGE,
  WINDOW_CLOSED_MESSAGE,
} from "@/features/tracking-executions/lib/workflow-outbound";
import {
  sendTemplateToLead,
  toWorkflowTemplateContent,
  type WorkflowTemplateContent,
} from "@/features/tracking-executions/lib/send-template-to-lead";
import { chargeStarsByAction } from "@/features/stars/lib/charge-by-action";
import { AGENT_STARS_ACTIONS } from "../agent-stars-actions";
import { getByPath, interpolate, isAttendanceFlowContext } from "../workflow-context";
import { resolveReplyDeadline } from "@/features/attendance-flows/lib/nodes";
import {
  LINK_BUTTON_TYPE,
  fillLinkButtonUrl,
  linkButtonUrlProblem,
  parseMessageHeader,
} from "@/features/attendance-flows/lib/interactive-message";
import { sendLinkToLead } from "@/features/tracking-executions/lib/send-link-to-lead";
import { sendMessageExecutor as classicSendMessageExecutor } from "@/features/tracking-executions/components/send-message/executor";
import { sendProposalExecutor as classicSendProposalExecutor } from "@/features/tracking-executions/components/send-proposal/executor";
import { sendContractExecutor as classicSendContractExecutor } from "@/features/tracking-executions/components/send-contract/executor";
import { moveLeadExecutor as classicMoveLeadExecutor } from "@/features/tracking-executions/components/move-lead/executor";
import { hasPlaceholderText } from "../placeholder-text";
import type { NodeExecutor } from "../run-workflow";
import { runClassicNodeInAgentMode } from "./classic-node";
import type { NodeExecutor as ClassicNodeExecutor } from "@/features/tracking-executions/types";
import { createMessageFiller } from "./message-variables";
import { flowOriginOf, type FlowMessageOrigin } from "../flow-origin";

const PLACEHOLDER_NOT_SENT_MESSAGE =
  'Mensagem com texto de exemplo ("[Escreva aqui…]") não foi enviada. Troque o texto no passo.';

// ─── CHECK_PAYMENT ─────────────────────────────────
// data: {
//   provider: "STRIPE" | "ASAAS",
//   paymentId?: string,    // ID direto (externalId)
//   leadId?: string,       // OU procura último pagamento desse lead
// }
export const checkPaymentExecutor: NodeExecutor = async ({ data, context }) => {
  const provider = String(data.provider ?? "STRIPE").toUpperCase();
  const paymentIdRaw = data.paymentId ? String(data.paymentId) : "";
  const leadIdRaw = data.leadId
    ? String(data.leadId)
    : (context.lead as Record<string, unknown> | undefined)?.id
      ? String((context.lead as Record<string, unknown>).id)
      : "";

  const paymentId = paymentIdRaw.includes("{{")
    ? interpolate(context, paymentIdRaw)
    : paymentIdRaw;
  const leadId = leadIdRaw.includes("{{")
    ? interpolate(context, leadIdRaw)
    : leadIdRaw;

  // Estratégia 1: paymentId direto via StarsPayment.externalId
  if (paymentId) {
    const sp = await prisma.starsPayment.findFirst({
      where: { externalId: paymentId },
      select: {
        status: true,
        amountBrl: true,
        provider: true,
        createdAt: true,
      },
    });
    if (sp) {
      const paid = sp.status === "paid";
      return {
        output: {
          paid,
          status: sp.status,
          amount: sp.amountBrl,
          provider: sp.provider,
          checkedAt: new Date().toISOString(),
          vars: { lastPaymentStatus: sp.status },
        },
        chosenOutput: paid
          ? "paid"
          : sp.status === "pending"
            ? "pending"
            : "failed",
      };
    }
  }

  // Estratégia 2: leadId → último NasaRouteEnrollment com Stripe Intent
  if (leadId && provider === "STRIPE") {
    const enrollment = await prisma.nasaRouteEnrollment.findFirst({
      where: {
        lead: { is: { id: leadId } },
      } as never,
      orderBy: { enrolledAt: "desc" },
      select: {
        status: true,
        paidBrlCents: true,
        stripePaymentIntentId: true,
        enrolledAt: true,
      },
    });
    if (enrollment) {
      const paid = enrollment.status === "PAID";
      return {
        output: {
          paid,
          status: enrollment.status,
          amountCents: enrollment.paidBrlCents,
          intentId: enrollment.stripePaymentIntentId,
          vars: { lastPaymentStatus: enrollment.status },
        },
        chosenOutput: paid ? "paid" : "pending",
      };
    }
  }

  return {
    output: {
      paid: false,
      status: "not_found",
      checkedAt: new Date().toISOString(),
    },
    chosenOutput: "failed",
  };
};

// ─── SEND_VOICE ────────────────────────────────────
// data: { text?: string, textPath?: string, voice?: string, organizationId?, leadId?, trackingId? }
export const sendVoiceExecutor: NodeExecutor = async ({
  data,
  context,
  dryRun,
}) => {
  const textRaw = data.text
    ? String(data.text)
    : data.textPath
      ? String(getByPath(context, String(data.textPath)) ?? "")
      : "";
  const voice = String(data.voice ?? "shimmer"); // OpenAI voices: alloy|echo|fable|onyx|nova|shimmer
  const orgId = String(
    data.organizationId ?? context.trigger?.organizationId ?? "",
  );
  const leadId = String(
    data.leadId ??
      (context.lead as Record<string, unknown> | undefined)?.id ??
      "",
  );
  const trackingId = String(
    data.trackingId ??
      (context.lead as Record<string, unknown> | undefined)?.trackingId ??
      "",
  );

  const text = interpolate(context, textRaw).trim();
  if (!text) {
    return {
      output: { error: "Texto vazio pra TTS" },
      status: "FAILED",
      errorMessage: "text obrigatório",
    };
  }
  if (!leadId || !trackingId) {
    return {
      output: { error: "leadId/trackingId obrigatórios" },
      status: "FAILED",
      errorMessage: "lead/tracking ausente",
    };
  }

  if (dryRun) {
    return {
      output: { dryRun: true, preview: text.slice(0, 100), voice },
    };
  }

  // Voz só existe na OpenAI: usa a chave OpenAI da plataforma mesmo com outra IA na frente (spec 0154).
  const openAiApiKey = await platformKeyFor("openai");
  if (!openAiApiKey) {
    return {
      output: { error: "Chave OpenAI da plataforma ausente" },
      status: "FAILED",
      errorMessage: "openai_key_missing",
    };
  }

  const voiceCredentials = requireUazapiCredentials(
    await resolveWorkflowProvider(trackingId),
    VOICE_UNSUPPORTED_MESSAGE,
  );

  // 1. Gera áudio via OpenAI Audio API
  const openai = new OpenAI({ apiKey: openAiApiKey });
  const speech = await openai.audio.speech.create({
    model: "tts-1",
    voice: voice as "alloy" | "echo" | "fable" | "onyx" | "nova" | "shimmer",
    input: text,
    response_format: "opus", // melhor pra WhatsApp ptt
  });
  const audioBuf = Buffer.from(await speech.arrayBuffer());

  // 2. Sobe pro R2 (storage existente) pra ter URL pública
  // R2 helper: src/lib/r2-url.ts + src/lib/s3-client.ts (uploadObject pattern)
  // Pra simplificar Fase 2: usa data:URL inline e deixa uazapi resolver.
  // Fase 4 vai integrar com upload R2 + getSignedUrl.
  const base64 = audioBuf.toString("base64");
  const dataUrl = `data:audio/ogg;base64,${base64}`;

  // 3. Lead + instância WhatsApp
  const lead = await prisma.lead.findUnique({
    where: { id: leadId },
    select: { phone: true, isActive: true },
  });
  if (!lead?.phone) {
    throw new NonRetriableError("Lead sem telefone pra envio de voz");
  }

  // 4. Envia como ptt (push-to-talk = mensagem de voz)
  const result = await sendMedia(
    voiceCredentials.token,
    {
      number: lead.phone,
      type: "ptt",
      file: dataUrl,
      mimetype: "audio/ogg",
      delay: 1200,
    },
    voiceCredentials.baseUrl,
  );

  if (orgId) {
    const charge = await chargeStarsByAction(orgId, AGENT_STARS_ACTIONS.SEND_VOICE, {
      description: "Voz IA gerada e enviada",
      appSlug: "agent",
    }).catch((err) => {
      console.warn("[send-voice charge]", err);
      return null;
    });
    await recordAiUsage({
      resourceId: "workflows.speech",
      organizationId: orgId,
      provider: "openai",
      modelId: "tts-1",
      keySource: "platform",
      quantity: text.length,
      quantityUnit: "characters",
      starsCharged: charge?.cost ?? 0,
      trackingId: String(trackingId),
      leadId: String(leadId),
    });
  }

  return {
    output: {
      sent: true,
      messageId: result?.response?.fileUrl ?? null,
      textPreview: text.slice(0, 100),
    },
    starsSpent: 1,
  };
};

// ─── SEND_MEDIA ────────────────────────────────────
// data: {
//   mediaType: "IMAGE"|"VIDEO"|"AUDIO"|"DOCUMENT",
//   url: string,                  // pode usar {{vars.foo}} ou {{lead.x}}
//   caption?: string,
//   fileName?: string,            // pra DOCUMENT
//   leadId?, trackingId?, organizationId?
// }
const MEDIA_TYPE_MAP: Record<string, CanonicalMediaKind> = {
  IMAGE: "image",
  VIDEO: "video",
  AUDIO: "audio",
  DOCUMENT: "document",
};

export const sendMediaExecutor: NodeExecutor = async ({
  data,
  context,
  dryRun,
}) => {
  const mediaTypeRaw = String(data.mediaType ?? "IMAGE").toUpperCase();
  const uazapiType = MEDIA_TYPE_MAP[mediaTypeRaw];
  if (!uazapiType) {
    return {
      output: { error: `mediaType inválido: ${mediaTypeRaw}` },
      status: "FAILED",
      errorMessage: "invalid_media_type",
    };
  }

  const urlRaw = String(data.url ?? "");
  const captionRaw = String(data.caption ?? "");
  const fileNameRaw = String(data.fileName ?? "");
  const url = interpolate(context, urlRaw);
  const caption = interpolate(context, captionRaw);
  const fileName = interpolate(context, fileNameRaw);
  const orgId = String(
    data.organizationId ?? context.trigger?.organizationId ?? "",
  );
  const leadId = String(
    data.leadId ??
      (context.lead as Record<string, unknown> | undefined)?.id ??
      "",
  );
  const trackingId = String(
    data.trackingId ??
      (context.lead as Record<string, unknown> | undefined)?.trackingId ??
      "",
  );

  if (!url || !leadId || !trackingId) {
    return {
      output: { error: "url, leadId e trackingId são obrigatórios" },
      status: "FAILED",
      errorMessage: "missing_required",
    };
  }
  if (uazapiType === "document" && !fileName) {
    return {
      output: { error: "fileName obrigatório pra documento" },
      status: "FAILED",
      errorMessage: "missing_filename",
    };
  }

  if (dryRun) {
    return {
      output: { dryRun: true, mediaType: uazapiType, url, caption },
    };
  }

  const lead = await prisma.lead.findUnique({
    where: { id: leadId },
    select: { phone: true, isActive: true },
  });
  if (!lead?.phone) {
    throw new NonRetriableError("Lead sem telefone pra envio de mídia");
  }
  const leadPhone = lead.phone;
  const resolved = await resolveWorkflowProvider(trackingId);
  await assertFreeFormWindowOpenForLead(resolved, { leadId, trackingId });

  const sent = await sendWithWorkflowErrors(() =>
    resolved.provider.sendMedia({
      kind: "media",
      mediaKind: uazapiType,
      to: leadPhone,
      mediaUrl: url,
      caption: caption || undefined,
      fileName: uazapiType === "document" ? fileName : undefined,
      typingDelayMs: 1500,
    }),
  );

  if (orgId) {
    await chargeStarsByAction(orgId, AGENT_STARS_ACTIONS.SEND_MEDIA, {
      description: `Mídia (${uazapiType}) enviada pelo agente IA`,
      appSlug: "agent",
    }).catch((err) => console.warn("[send-media charge]", err));
  }

  return {
    output: {
      sent: true,
      mediaType: uazapiType,
      url,
      externalMessageId: sent.externalMessageId,
    },
    starsSpent: 1,
  };
};

function toTemplateContent(
  rawTemplate: unknown,
  fillText: (text: string) => string,
): WorkflowTemplateContent | null {
  return toWorkflowTemplateContent(rawTemplate, fillText);
}

async function sendTemplateStep(params: {
  leadId: string;
  trackingId: string;
  template: WorkflowTemplateContent;
  origin?: FlowMessageOrigin | null;
}) {
  try {
    const result = await sendTemplateToLead(params);
    return {
      output: {
        sent: true,
        type: "TEMPLATE",
        templateName: params.template.templateName,
        messageId: result.messageId,
      },
    };
  } catch (err) {
    const errorMessage =
      err instanceof Error ? err.message : "send_template_failed";
    return {
      output: { error: errorMessage },
      status: "FAILED" as const,
      errorMessage,
    };
  }
}

// ─── SEND_MESSAGE ──────────────────────────────────
// Executor agent-mode pro SEND_MESSAGE. O engine antigo já tem um pelo
// `executor-registry.ts`, mas usa Inngest step/publish que não estão
// disponíveis aqui. Reutiliza `sendLinkToLead` (nome herdado — funciona
// pra qualquer texto, não só link).
//
// data: { action: { payload: { type: "TEXT", message: "..." } } }
//   OU: { action: { payload: { type: "BUTTONS", mode: "preset"|"inline",
//          presetId?, bodyText?, footerText?, buttons? } } }
// O texto suporta interpolação {{lead.name}}, {{vars.x}}, etc.
export const sendMessageExecutor: NodeExecutor = async ({
  nodeId,
  nodeType,
  data,
  context,
  dryRun,
}) => {
  // unwrap padrão dos node-data: action → payload → message
  const action =
    (data.action && typeof data.action === "object"
      ? (data.action as Record<string, unknown>)
      : data) ?? {};
  const payload =
    (action.payload && typeof action.payload === "object"
      ? (action.payload as Record<string, unknown>)
      : action) ?? {};

  const payloadType = String(payload.type ?? "TEXT").toUpperCase();

  // Envio para grupo (spec 0101): não depende de lead, então roda também em fluxo agendado.
  if (payloadType === GROUP_MESSAGE_TYPE) return runGroupMessageStep({ payload, context, dryRun });

  const leadId = String(
    (context.lead as Record<string, unknown> | undefined)?.id ?? "",
  );
  const trackingId = String(
    (context.lead as Record<string, unknown> | undefined)?.trackingId ?? "",
  );

  if (!leadId || !trackingId) {
    return {
      output: { error: "context.lead.id / trackingId obrigatórios" },
      status: "FAILED",
      errorMessage: "lead_or_tracking_missing",
    };
  }
  // Passo de fluxo que mandou: o chat mostra "Editar gatilho" (spec 0113, RF-20).
  const origin = flowOriginOf(context, nodeId);

  // ─── BUTTONS branch ───────────────────────────────────────────────
  // Passos de conversa (spec 0099): pedem algo ao cliente e esperam a resposta dele.
  if (payloadType === CONSENT_TYPE || payloadType === FORM_CHAT_TYPE) {
    const { runConsentStep, runFormChatStep } = await import("./conversation-steps");
    const stepParams = { nodeId, payload, context, dryRun, leadId, trackingId };
    return payloadType === CONSENT_TYPE ? runConsentStep(stepParams) : runFormChatStep(stepParams);
  }

  // Imagem, documento e envio para outro número (spec 0112): o mesmo envio do modo normal.
  const target = action.target as { sendMode?: unknown } | undefined;
  if (payloadType === "IMAGE" || payloadType === "DOCUMENT" || payloadType === "AUDIO" || payloadType === "VIDEO" || target?.sendMode === "CUSTOM") {
    if (dryRun) return { output: { dryRun: true, type: payloadType } };
    return runClassicNodeInAgentMode(classicSendMessageExecutor as ClassicNodeExecutor)({
      nodeId,
      nodeType,
      data,
      context,
      dryRun,
    });
  }

  const fillText = await createMessageFiller(context, leadId);
  if (!fillText) {
    return { output: { error: "lead_not_found" }, status: "FAILED", errorMessage: "Lead not found" };
  }

  // Fora da janela de 24h vai o template reserva, ou o passo para (o mesmo do modo normal).
  const closedWindowResult = async () => {
    const fallbackTemplate = toTemplateContent(action.fallbackTemplate, fillText);
    try {
      if (await isFreeFormWindowClosedForLead({ leadId, trackingId })) {
        if (fallbackTemplate) return sendTemplateStep({ leadId, trackingId, template: fallbackTemplate, origin });
        return { output: { error: WINDOW_CLOSED_MESSAGE }, status: "FAILED" as const, errorMessage: WINDOW_CLOSED_MESSAGE };
      }
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : "send_failed";
      return { output: { error: errorMessage }, status: "FAILED" as const, errorMessage };
    }
    return null;
  };
  const headerOf = (value: unknown) => {
    const header = parseMessageHeader(value);
    return header?.type === "text" ? { ...header, text: fillText(header.text ?? "").trim() } : header;
  };

  // Botão de link (spec 0143): texto com um botão que abre um site. A Meta não avisa o clique, então segue direto.
  if (payloadType === LINK_BUTTON_TYPE) {
    const bodyText = fillText(String(payload.message ?? "")).trim();
    const linkText = String(payload.ctaText ?? "").trim();
    const rawUrl = String(payload.ctaUrl ?? "");
    const footerText = payload.footerText ? fillText(String(payload.footerText)).trim() || undefined : undefined;
    const header = headerOf(payload.header);
    const problem = !bodyText ? "Texto da mensagem vazio" : !linkText ? "Texto do botão de link vazio" : linkButtonUrlProblem(rawUrl);
    if (problem) return { output: { error: problem }, status: "FAILED", errorMessage: problem };
    if (dryRun) return { output: { dryRun: true, type: LINK_BUTTON_TYPE, preview: bodyText.slice(0, 200), link: rawUrl } };

    const closedWindow = await closedWindowResult();
    if (closedWindow) return closedWindow;
    if (hasPlaceholderText({ bodyText, footerText, linkText, header })) {
      return { output: { error: "placeholder_text" }, status: "FAILED", errorMessage: PLACEHOLDER_NOT_SENT_MESSAGE };
    }
    try {
      const { sendButtonsToLead } = await import("@/features/tracking-executions/lib/send-buttons-to-lead");
      const result = await sendButtonsToLead({
        leadId,
        trackingId,
        bodyText,
        footerText,
        buttons: [],
        header,
        cta: { text: linkText, url: fillLinkButtonUrl(rawUrl, fillText) },
        chargeStars: true,
        origin,
        forceOfficialInteractive: isAttendanceFlowContext(context),
      });
      return { output: { sent: true, type: LINK_BUTTON_TYPE, messageId: result.messageId, viaInChat: result.viaInChat } };
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : "send_link_button_failed";
      return { output: { error: errorMessage }, status: "FAILED", errorMessage };
    }
  }

  if (payloadType === "BUTTONS") {
    const { sendButtonsToLead } =
      await import("@/features/tracking-executions/lib/send-buttons-to-lead");
    let bodyText = "";
    let footerText: string | undefined;
    let buttons: Array<{ text: string; id: string; tagId?: string; description?: string }> = [];
    let menuFormat: "BUTTON" | "LIST" = "BUTTON";
    let listButton: string | undefined;

    if (payload.mode === "preset" && typeof payload.presetId === "string") {
      const { default: prisma } = await import("@/lib/prisma");
      const preset = await prisma.aiButtonPreset.findUnique({
        where: { id: payload.presetId },
        select: {
          bodyText: true,
          footerText: true,
          buttons: true,
          menuFormat: true,
          listButton: true,
          isActive: true,
        },
      });
      if (!preset || !preset.isActive) {
        return {
          output: { error: "preset_not_found_or_inactive" },
          status: "FAILED",
          errorMessage: "Preset de botões não encontrado ou inativo",
        };
      }
      bodyText = preset.bodyText ?? "";
      footerText = preset.footerText ?? undefined;
      menuFormat = preset.menuFormat === "LIST" ? "LIST" : "BUTTON";
      listButton = preset.listButton ?? undefined;
      const raw = preset.buttons as unknown;
      buttons = Array.isArray(raw)
        ? raw
            .filter(
              (b): b is Record<string, unknown> =>
                typeof b === "object" && b !== null,
            )
            .map((b) => ({
              text: typeof b.text === "string" ? b.text : "",
              id: typeof b.id === "string" ? b.id : "",
              tagId: typeof b.tagId === "string" ? b.tagId : undefined,
            }))
            .filter((b) => b.text && b.id)
        : [];
    } else {
      bodyText = String(payload.bodyText ?? "");
      footerText = payload.footerText ? String(payload.footerText) : undefined;
      menuFormat = payload.menuFormat === "LIST" ? "LIST" : "BUTTON";
      listButton =
        typeof payload.listButton === "string" ? payload.listButton : undefined;
      buttons = Array.isArray(payload.buttons)
        ? (payload.buttons as Array<unknown>)
            .filter(
              (b): b is Record<string, unknown> =>
                typeof b === "object" && b !== null,
            )
            .map((b) => ({
              text: typeof b.text === "string" ? b.text : "",
              id: typeof b.id === "string" ? b.id : "",
              tagId: typeof b.tagId === "string" ? b.tagId : undefined,
              description: typeof b.description === "string" ? b.description : undefined,
            }))
            .filter((b) => b.text && b.id)
        : [];
    }

    bodyText = fillText(bodyText).trim();
    if (footerText) footerText = fillText(footerText);
    const header = payload.mode === "preset" ? undefined : headerOf(payload.header);

    if (!bodyText) {
      return {
        output: { error: "menu_body_empty" },
        status: "FAILED",
        errorMessage: "Texto principal do menu vazio",
      };
    }
    if (buttons.length === 0) {
      return {
        output: { error: "menu_no_buttons" },
        status: "FAILED",
        errorMessage: "Menu sem botões válidos",
      };
    }

    if (dryRun) {
      return {
        output: {
          dryRun: true,
          type: "BUTTONS",
          preview: bodyText.slice(0, 200),
          buttons: buttons.map((b) => b.text),
        },
      };
    }

    const closedWindow = await closedWindowResult();
    if (closedWindow) return closedWindow;
    if (hasPlaceholderText({ bodyText, footerText, buttons, header })) {
      return { output: { error: "placeholder_text" }, status: "FAILED", errorMessage: PLACEHOLDER_NOT_SENT_MESSAGE };
    }

    try {
      const result = await sendButtonsToLead({
        leadId,
        trackingId,
        bodyText,
        footerText,
        buttons,
        menuFormat,
        listButton,
        header,
        chargeStars: true,
        origin,
        forceOfficialInteractive: isAttendanceFlowContext(context),
      });
      // Espera o clique e segue um caminho por resposta (spec 0090, seção F). Só com o interruptor
      // ligado e marcado no quadro; sem isso o menu segue pela saída única de sempre. No FlowAstro vale
      // sempre: é o coração do fluxo de atendimento (spec 0139).
      const canWaitForClick = isMetaInteractiveOn() || isAttendanceFlowContext(context);
      if (canWaitForClick && payload.waitForReply === true && payload.mode !== "preset") {
        const replyTimeoutMinutes = Number(payload.replyTimeoutMinutes);
        return {
          status: "WAITING",
          output: {
            sent: true,
            type: "BUTTONS",
            messageId: result.messageId,
            eventNames: ["message-incoming"],
            // FlowAstro: sem prazo por padrão, espera até a resposta (spec 0139, D-13).
            timeoutMinutes: isAttendanceFlowContext(context)
              ? resolveReplyDeadline(payload.replyTimeoutMinutes).timeoutMinutes
              : Number.isFinite(replyTimeoutMinutes) && replyTimeoutMinutes > 0
                ? replyTimeoutMinutes
                : DEFAULT_REPLY_TIMEOUT_MINUTES,
            resumeOutputFrom: RESUME_BY_BUTTON_REPLY,
            buttonIds: buttons.map((button) => button.id),
          },
        };
      }
      return {
        output: {
          sent: true,
          type: "BUTTONS",
          messageId: result.messageId,
          viaInChat: result.viaInChat,
          buttonsCount: buttons.length,
        },
      };
    } catch (err) {
      return {
        output: {
          error: err instanceof Error ? err.message : "send_buttons_failed",
        },
        status: "FAILED",
        errorMessage:
          err instanceof Error ? err.message : "send_buttons_failed",
      };
    }
  }

  // ─── TEMPLATE branch (API Oficial) ────────────────────────────────
  if (payloadType === "TEMPLATE") {
    const template = toTemplateContent(payload, fillText);
    if (!template) {
      return {
        output: { error: "template_missing" },
        status: "FAILED",
        errorMessage: "Selecione um template aprovado",
      };
    }
    if (dryRun) {
      return {
        output: {
          dryRun: true,
          type: "TEMPLATE",
          templateName: template.templateName,
          headerParameters: template.headerParameters,
          bodyParameters: template.bodyParameters,
        },
      };
    }
    return sendTemplateStep({ leadId, trackingId, template, origin });
  }

  // ─── TEXT branch (default) ────────────────────────────────────────
  const rawText = String(payload.message ?? payload.text ?? "");
  const text = fillText(rawText).trim();

  if (!text) {
    return {
      output: { error: "Mensagem vazia depois da interpolação" },
      status: "FAILED",
      errorMessage: "empty_message",
    };
  }

  if (dryRun) {
    return {
      output: {
        dryRun: true,
        preview: text.slice(0, 200),
      },
    };
  }

  // Template reserva: na API Oficial, fora da janela de 24h, vai no lugar
  // do texto em vez de o passo falhar.
  const fallbackTemplate = toTemplateContent(action.fallbackTemplate, fillText);
  if (fallbackTemplate) {
    try {
      const isWindowClosed = await isFreeFormWindowClosedForLead({
        leadId,
        trackingId,
      });
      if (isWindowClosed) {
        return sendTemplateStep({
          leadId,
          trackingId,
          template: fallbackTemplate,
          origin,
        });
      }
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : "send_failed";
      return { output: { error: errorMessage }, status: "FAILED", errorMessage };
    }
  }

  if (hasPlaceholderText(rawText)) {
    return { output: { error: "placeholder_text" }, status: "FAILED", errorMessage: PLACEHOLDER_NOT_SENT_MESSAGE };
  }

  try {
    const result = await sendLinkToLead({
      leadId,
      trackingId,
      body: text,
      origin,
    });
    return {
      output: {
        sent: true,
        messageId: result.messageId,
        viaInChat: result.viaInChat,
        textPreview: text.slice(0, 100),
      },
    };
  } catch (err) {
    return {
      output: { error: err instanceof Error ? err.message : "send_failed" },
      status: "FAILED",
      errorMessage: err instanceof Error ? err.message : "send_failed",
    };
  }
};

// ─── TAG ────────────────────────────────────────────
// Aplica/remove tags em massa no lead atual do contexto.
//
// data: {
//   action: { type: "ADD" | "REMOVE", tagsIds: string[] }
// }
// Aceita tanto data.action.tagsIds (formato unwrap) quanto data.tagsIds (flat).
export const tagExecutor: NodeExecutor = async ({ data, context, dryRun }) => {
  const action =
    (data.action && typeof data.action === "object"
      ? (data.action as Record<string, unknown>)
      : data) ?? {};
  const type = String(action.type ?? "ADD").toUpperCase();
  const rawTagsIds = Array.isArray(action.tagsIds)
    ? (action.tagsIds as string[])
    : [];
  // Filtra placeholders de presets agent-mode (`<<TAG_OPCAO_X_ID>>` e
  // afins) e IDs vazios. Sem isso, o `leadTag.create` abaixo viola FK
  // e o workflow inteiro falha — bug reportado em workflows herdados
  // dos presets do sistema (closer-com-followup, proposta-contrato).
  // Defesa em profundidade: o TagDialog tenta evitar que cheguem aqui,
  // mas workflows antigos podem ter placeholders presos no banco.
  const PLACEHOLDER_RX = /^<<.+>>$/;
  const skippedPlaceholders = rawTagsIds.filter(
    (id) => !id || PLACEHOLDER_RX.test(id),
  );
  const tagsIds = rawTagsIds.filter((id) => id && !PLACEHOLDER_RX.test(id));
  const leadId = String(
    (context.lead as Record<string, unknown> | undefined)?.id ?? "",
  );

  if (!leadId) {
    return {
      output: { error: "context.lead.id obrigatório" },
      status: "FAILED",
      errorMessage: "lead_missing",
    };
  }
  // Se TODAS as tags eram placeholders, não falha — só skip com aviso.
  // Workflow continua pra próximo nó. Status SUCCESS pra não tratar
  // como erro fatal no runtime.
  if (tagsIds.length === 0 && skippedPlaceholders.length > 0) {
    console.warn(
      `[tag-executor] skipping node — all ${skippedPlaceholders.length} tagsIds são placeholders não resolvidos:`,
      skippedPlaceholders,
    );
    return {
      output: {
        skipped: true,
        reason: "all_placeholders",
        placeholders: skippedPlaceholders,
        hint: "Edite o nó TAG no canvas e substitua o(s) placeholder(s) por tags reais.",
      },
    };
  }
  if (tagsIds.length === 0) {
    return {
      output: { error: "tagsIds vazio" },
      status: "FAILED",
      errorMessage: "no_tags",
    };
  }

  if (dryRun) {
    return {
      output: {
        dryRun: true,
        action: type,
        tagsIds,
        ...(skippedPlaceholders.length > 0 && {
          skippedPlaceholders,
          placeholderWarning: `${skippedPlaceholders.length} placeholder(s) seriam ignorado(s) no run real.`,
        }),
      },
    };
  }

  try {
    // Como no modo normal: etiqueta arquivada ou apagada é ignorada, sem derrubar o passo.
    // Só etiquetas da empresa do lead: os ids vêm do passo e não podem apontar para outra empresa.
    const leadTracking = await prisma.lead.findUnique({
      where: { id: leadId },
      select: { tracking: { select: { organizationId: true } } },
    });
    const activeTags = leadTracking
      ? await prisma.tag.findMany({
          where: { id: { in: tagsIds }, archivedAt: null, organizationId: leadTracking.tracking.organizationId },
          select: { id: true },
        })
      : [];
    const activeTagIds = activeTags.map((tag) => tag.id);

    // Track quais tags REALMENTE foram aplicadas/removidas (não-dup) — só
    // grava na jornada o que mudou, pra não inflar timeline com noise.
    const changedTagIds: string[] = [];

    if (type === "REMOVE") {
      const result = await prisma.leadTag.deleteMany({
        where: { leadId, tagId: { in: activeTagIds } },
      });
      // deleteMany retorna count, não os IDs. Assume que removeu todos que
      // existiam — se contar > 0, registra na jornada todas as tagsIds
      // pedidas (acurácia "boa o suficiente" pra timeline).
      if (result.count > 0) changedTagIds.push(...activeTagIds);
    } else {
      // ADD — upsert por (leadId, tagId) pra evitar dup. Usa loop porque
      // o composite key não suporta createMany direto. Track quais foram
      // NOVAS (upsert retorna o registro existente em ambos casos — então
      // checamos createdAt vs now pra distinguir).
      for (const tagId of activeTagIds) {
        const before = await prisma.leadTag.findUnique({
          where: { leadId_tagId: { leadId, tagId } },
          select: { id: true },
        });
        if (!before) {
          await prisma.leadTag.create({ data: { leadId, tagId } });
          changedTagIds.push(tagId);
        }
      }
    }

    // Atualiza o card no quadro na hora, como o modo normal.
    const leadInContext = (context.lead ?? {}) as Record<string, unknown>;
    if (changedTagIds.length > 0 && leadInContext.trackingId && leadInContext.statusId) {
      const { publishLeadChanged } = await import("@/features/leads/realtime/publish");
      await publishLeadChanged({
        leadId,
        trackingId: String(leadInContext.trackingId),
        statusId: String(leadInContext.statusId),
        fields: ["tag"],
      }).catch((error: unknown) => console.warn("[tag-executor] publish lead changed failed", error));
    }

    // ── Jornada do lead ─────────────────────────────────────────────
    // Grava LeadJourneyEvent(kind: tag_added | tag_removed) pra que tag
    // aplicada por workflow apareça em "Detalhes do lead → Histórico"
    // igual quando atendente adiciona pela UI. Sem isso, tags do agente
    // sumiam silenciosamente da timeline (visíveis só no leadTags).
    // Best-effort — falha não derruba o workflow.
    if (changedTagIds.length > 0) {
      const { trackLeadEvent } = await import("@/lib/lead-journey/track");
      for (const tagId of changedTagIds) {
        await trackLeadEvent({
          leadId,
          kind: type === "REMOVE" ? "tag_removed" : "tag_added",
          actorId: null, // sistema/workflow — não há atendente humano
          metadata: {
            tagId,
            source: "agent_workflow",
            workflowId: context.workflowId ?? "",
          },
        });
      }
    }

    // ── Broadcast pro engine de WAIT_FOR_EVENT acordar ──────────────
    // Workflows com WAIT_FOR_EVENT([lead-tagged, ...]) precisam saber
    // quando tag é aplicada — inclusive pela tag-aplicada-por-outro-
    // workflow. Sem o broadcast, race no WAIT só funcionava pra tag
    // via UI (add-tags) ou IA (apply-tags-by-ai). Best-effort.
    if (
      type === "ADD" &&
      changedTagIds.length > 0 &&
      context.lead &&
      typeof context.lead === "object"
    ) {
      const trackingId = String(
        (context.lead as Record<string, unknown>).trackingId ?? "",
      );
      const orgId = String(context.trigger?.organizationId ?? "");
      if (trackingId) {
        try {
          const { broadcastAgentWorkflowEvent } =
            await import("@/inngest/utils");
          await broadcastAgentWorkflowEvent({
            event: "lead-tagged",
            leadId,
            trackingId,
            organizationId: orgId || undefined,
            extra: { tagIds: changedTagIds },
          });
        } catch (err) {
          console.warn("[tag-executor] broadcast lead-tagged failed", err);
        }
      }
    }

    // Etiqueta posta pelo fluxo dispara "Lead com Tag" como a posta à mão (spec 0154, RF-7). Só a que entrou agora,
    // e nunca o próprio fluxo: é o que segura a repetição (CB-7).
    const startedWorkflowIds =
      type === "ADD" && changedTagIds.length > 0
        ? await dispatchLeadTaggedFromFlow({ leadId, tagIds: changedTagIds, currentWorkflowId: context.workflowId ?? "" }).catch(
            (error: unknown) => {
              console.warn("[tag-executor] dispatch lead-tagged failed", error);
              return [] as string[];
            },
          )
        : [];

    return {
      output: {
        applied: true,
        action: type,
        tagsIds,
        journeyTracked: changedTagIds.length,
        ...(startedWorkflowIds.length > 0 && { startedWorkflowIds }),
        // Reporta placeholders skipados pro timeline aparecer aviso
        // (UI já trata `output.skippedPlaceholders` em outros nós).
        ...(skippedPlaceholders.length > 0 && {
          skippedPlaceholders,
          placeholderWarning: `${skippedPlaceholders.length} placeholder(s) ignorado(s) — edite o nó pra substituir por tags reais.`,
        }),
      },
    };
  } catch (err) {
    return {
      output: { error: err instanceof Error ? err.message : "tag_failed" },
      status: "FAILED",
      errorMessage: err instanceof Error ? err.message : "tag_failed",
    };
  }
};

async function dispatchLeadTaggedFromFlow(params: { leadId: string; tagIds: string[]; currentWorkflowId: string }): Promise<string[]> {
  const lead = await prisma.lead.findUnique({ where: { id: params.leadId } });
  if (!lead) return [];
  const { findLeadTaggedMatchingWorkflows } = await import("@/features/triggers/components/lead-tagged/find-matching-workflows");
  const workflows = (await findLeadTaggedMatchingWorkflows({ trackingId: lead.trackingId, tagIds: params.tagIds })).filter(
    (workflow) => workflow.id !== params.currentWorkflowId,
  );
  if (workflows.length === 0) return [];
  const [{ dispatchLeadTagged }, { getLastLeadMessage }] = await Promise.all([
    import("@/inngest/utils"),
    import("@/features/tracking-executions/lib/lead-message"),
  ]);
  const leadMessage = await getLastLeadMessage(lead.id);
  await Promise.all(workflows.map((workflow) => dispatchLeadTagged({ workflowId: workflow.id, lead, tagIds: params.tagIds, leadMessage })));
  return workflows.map((workflow) => workflow.id);
}

// ─── SEND_PROPOSAL / SEND_CONTRACT / MOVE_LEAD ─────────────────────
// Mesmo executor do modo normal (spec 0112), com o `data` da janela do editor valendo sobre o
// `action` dos fluxos gerados. Mover Lead devolve o lead já na coluna nova para os passos seguintes.
export const sendProposalExecutor: NodeExecutor = runClassicNodeInAgentMode(
  classicSendProposalExecutor as ClassicNodeExecutor,
);

export const sendContractExecutor: NodeExecutor = runClassicNodeInAgentMode(
  classicSendContractExecutor as ClassicNodeExecutor,
);

const classicMoveLeadInAgentMode = runClassicNodeInAgentMode(
  classicMoveLeadExecutor as ClassicNodeExecutor,
);

// Sem funil escolhido no passo, move dentro do funil atual do lead.
export const moveLeadExecutor: NodeExecutor = (params) => {
  const nodeAction =
    params.data.action && typeof params.data.action === "object"
      ? (params.data.action as Record<string, unknown>)
      : {};
  const currentTrackingId = (params.context.lead as Record<string, unknown> | undefined)?.trackingId;
  return classicMoveLeadInAgentMode({
    ...params,
    data: { ...params.data, trackingId: params.data.trackingId ?? nodeAction.trackingId ?? currentTrackingId },
  });
};
