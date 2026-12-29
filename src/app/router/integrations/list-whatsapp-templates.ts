import { requiredAuthMiddleware } from "@/app/middlewares/auth";
import { requireTrackingMemberMiddleware } from "@/app/middlewares/chat-access";
import { base } from "@/app/middlewares/base";
import prisma from "@/lib/prisma";
import { WhatsAppProvider } from "@/generated/prisma/enums";
import { decryptStoredMetaCredentialsPartial } from "@/features/tracking-chat/lib/providers/meta-credentials";
import { getMessageTemplates } from "@/http/whats-oficial";
import type { MessageTemplate } from "@/http/whats-oficial";
import z from "zod";

/**
 * Lista os templates HSM aprovados da WABA de um tracking `META_CLOUD`
 * (Fase 9). Fetch ao vivo da Graph API — sem persistência local nesta fase.
 *
 * Devolve um shape enxuto pra UI: nome, idioma, categoria, texto do corpo,
 * contagem de variáveis (body + header de texto) e tipo de header. Templates
 * com header de mídia (`IMAGE`/`VIDEO`/`DOCUMENT`) NÃO são enviáveis nesta
 * fase — sinalizamos via `sendable: false` pra UI ocultar/avisar.
 */

export interface WhatsAppTemplateSummary {
  name: string;
  language: string;
  category: string;
  bodyText: string;
  bodyVariableCount: number;
  headerType: "NONE" | "TEXT" | "IMAGE" | "VIDEO" | "DOCUMENT" | "LOCATION";
  headerText: string | null;
  headerVariableCount: number;
  /** `false` quando o template usa recursos não suportados no envio (Fase 9). */
  sendable: boolean;
  /**
   * Enviável pelos fluxos (spec 0159, RF-9): também aceita botões fixos (resposta rápida, telefone, link sem variável).
   * Só o envio dos fluxos manda os botões de resposta rápida; as outras telas continuam usando `sendable`.
   */
  flowSendable: boolean;
  hasButtons: boolean;
  /** Modelo de Autenticação com o botão de copiar o código: o envio precisa mandar o código também no botão. */
  hasCodeButton: boolean;
  /** Botões de resposta rápida, na posição em que estão no template. */
  quickReplies: TemplateQuickReply[];
}

export interface TemplateQuickReply {
  index: number;
  text: string;
}

function isStaticButton(button: { type: string; url?: string }): boolean {
  if (button.type === "QUICK_REPLY" || button.type === "PHONE_NUMBER") return true;
  return button.type === "URL" && !!button.url && !button.url.includes("{{");
}

function isCodeButton(button: { type: string; url?: string }): boolean {
  return button.type === "OTP" || (button.type === "URL" && !!button.url && button.url.includes("{{"));
}

function countPlaceholders(text: string | undefined): number {
  if (!text) return 0;
  const matches = text.match(/\{\{\s*\d+\s*\}\}/g);
  return matches ? new Set(matches).size : 0;
}

export function summarizeTemplate(template: MessageTemplate): WhatsAppTemplateSummary {
  const body = template.components.find((component) => component.type === "BODY");
  const header = template.components.find(
    (component) => component.type === "HEADER",
  );
  const buttons = template.components.find((component) => component.type === "BUTTONS")?.buttons ?? [];
  const hasButtons = buttons.length > 0;

  const headerType = (header?.format ?? (header ? "TEXT" : "NONE")) as
    WhatsAppTemplateSummary["headerType"];
  const headerVariableCount =
    headerType === "TEXT" ? countPlaceholders(header?.text) : 0;

  // Enviável nesta fase: header inexistente ou de TEXTO. Header de mídia e
  // botões dinâmicos ficam pra Fase 10 (o envio só preenche body/header-texto).
  const hasSupportedHeader = headerType === "NONE" || headerType === "TEXT";
  const sendable = hasSupportedHeader && !hasButtons;
  const flowSendable = hasSupportedHeader && buttons.every(isStaticButton);
  const quickReplies = buttons.flatMap((button, index) =>
    button.type === "QUICK_REPLY" && button.text ? [{ index, text: button.text }] : [],
  );

  return {
    name: template.name,
    language: template.language,
    category: template.category,
    bodyText: body?.text ?? "",
    bodyVariableCount: countPlaceholders(body?.text),
    headerType,
    headerText: headerType === "TEXT" ? (header?.text ?? null) : null,
    headerVariableCount,
    sendable,
    flowSendable,
    hasButtons,
    hasCodeButton: template.category === "AUTHENTICATION" && buttons.length === 1 && isCodeButton(buttons[0]),
    quickReplies,
  };
}

/** Por que a lista não sai, em texto para a pessoa (ou a IA) entender. */
export class TemplateListError extends Error {
  constructor(
    message: string,
    readonly kind: "not_found" | "unsupported" | "incomplete",
  ) {
    super(message);
  }
}

/**
 * Templates aprovados da WABA do número. Usado pela tela e pelo MCP do FlowAstro (spec 0144, RF-7). Confere que o
 * número é da empresa antes de falar com a Meta.
 */
export async function loadApprovedTemplates(params: { trackingId: string; organizationId: string }): Promise<WhatsAppTemplateSummary[]> {
  const instance = await prisma.whatsAppInstance.findUnique({
    where: { trackingId: params.trackingId },
    select: {
      organizationId: true,
      provider: true,
      metaAccessToken: true,
      metaPhoneNumberId: true,
      metaAppSecret: true,
      metaVerifyToken: true,
      metaBusinessAccountId: true,
    },
  });
  if (!instance || instance.organizationId !== params.organizationId) {
    throw new TemplateListError("Instância não encontrada", "not_found");
  }
  if (instance.provider !== WhatsAppProvider.META_CLOUD) {
    throw new TemplateListError("Templates só estão disponíveis para instâncias com a API Oficial (Meta Cloud).", "unsupported");
  }
  if (!instance.metaBusinessAccountId) {
    throw new TemplateListError("Conta WhatsApp Business (WABA) não configurada. Reconecte a instância via Meta.", "incomplete");
  }
  const credentials = decryptStoredMetaCredentialsPartial({
    metaAccessToken: instance.metaAccessToken,
    metaPhoneNumberId: instance.metaPhoneNumberId,
    metaAppSecret: instance.metaAppSecret,
    metaVerifyToken: instance.metaVerifyToken,
    metaBusinessAccountId: instance.metaBusinessAccountId,
  });
  const response = await getMessageTemplates(credentials.accessToken, instance.metaBusinessAccountId);
  return response.data.filter((template) => template.status === "APPROVED").map(summarizeTemplate);
}

export const listWhatsAppTemplates = base
  .use(requiredAuthMiddleware)
  .route({
    method: "GET",
    path: "/integrations/whatsapp-templates",
    summary: "List approved Meta Cloud message templates for a tracking",
    tags: ["Integrations", "WhatsApp Provider"],
  })
  .input(z.object({ trackingId: z.string() }))
  .use(requireTrackingMemberMiddleware)
  .handler(async ({ input, errors }) => {
    // Empresa do funil, não a ativa: o chat unificado abre conversa de outra empresa (spec 0160).
    const tracking = await prisma.tracking.findUnique({ where: { id: input.trackingId }, select: { organizationId: true } });
    if (!tracking) throw errors.NOT_FOUND({ message: "Funil não encontrado" });
    try {
      return { templates: await loadApprovedTemplates({ trackingId: input.trackingId, organizationId: tracking.organizationId }) };
    } catch (error) {
      if (!(error instanceof TemplateListError)) throw error;
      if (error.kind === "not_found") throw errors.NOT_FOUND({ message: error.message });
      throw errors.BAD_REQUEST({
        message: error.message,
        data: { code: error.kind === "unsupported" ? "PROVIDER_FEATURE_UNSUPPORTED" : "META_CREDENTIALS_INCOMPLETE" } as never,
      });
    }
  });
