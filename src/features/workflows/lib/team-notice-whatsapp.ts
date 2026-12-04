import "server-only";
import { chargeStarsByAction } from "@/features/stars/lib/charge-by-action";
import type { ResolvedOutboundProvider } from "@/features/tracking-chat/lib/providers";
import {
  assertTemplateSendable,
  loadTemplateQuickReplies,
  toTemplateButtonParameters,
  type WorkflowTemplateContent,
} from "@/features/tracking-executions/lib/send-template-to-lead";
import { isPhoneWindowOpen } from "@/features/tracking-executions/lib/workflow-outbound";

// Aviso por WhatsApp a alguém da equipe pelo número de um funil, oficial ou não (spec 0156, D-2 e D-6; spec 0167, RF-9).

export type TeamNoticeWhatsAppOutcome = "sent" | "template" | "window_closed" | "no_stars" | "failed";

/** Confere a janela de 24h do destino, cai no template reserva quando ela está fechada e não grava em conversa nenhuma. */
export async function sendTeamNoticeWhatsApp(params: {
  resolved: ResolvedOutboundProvider;
  trackingId: string;
  organizationId: string;
  phone: string;
  text: string;
  fallbackTemplate?: WorkflowTemplateContent | null;
  /** Linha do extrato de Stars. */
  chargeDescription?: string;
}): Promise<{ outcome: TeamNoticeWhatsAppOutcome; messageId?: string }> {
  try {
    const isWindowOpen = await isPhoneWindowOpen(params.resolved, { trackingId: params.trackingId, phone: params.phone });
    const template = isWindowOpen ? null : (params.fallbackTemplate ?? null);
    if (!isWindowOpen && !template) return { outcome: "window_closed" };
    if (template) assertTemplateSendable(params.resolved, template);
    const charge = await chargeStarsByAction(params.organizationId, "message_send", {
      appSlug: "message_send",
      description: params.chargeDescription ?? "FlowAstro — Avisar a equipe",
    });
    if (!charge.success) return { outcome: "no_stars" };
    if (template) {
      const quickReplies = await loadTemplateQuickReplies({
        trackingId: params.trackingId,
        organizationId: params.organizationId,
        template,
      });
      const sent = await params.resolved.provider.sendTemplate({
        kind: "template",
        to: params.phone,
        templateName: template.templateName,
        languageCode: template.languageCode,
        headerParameters: template.headerParameters.length ? template.headerParameters : undefined,
        bodyParameters: template.bodyParameters.length ? template.bodyParameters : undefined,
        buttonParameters: toTemplateButtonParameters(template, quickReplies),
      });
      return { outcome: "template", messageId: sent.externalMessageId };
    }
    const sent = await params.resolved.provider.sendText({ kind: "text", to: params.phone, body: params.text });
    return { outcome: "sent", messageId: sent.externalMessageId };
  } catch (error) {
    console.warn("[team-notice] aviso por WhatsApp falhou", error);
    return { outcome: "failed" };
  }
}
