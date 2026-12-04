import "server-only";

import prisma from "@/lib/prisma";
import { getCustomerWindow } from "@/features/tracking-chat/lib/customer-window";
import {
  findOrganizationSenderInstance,
  sendOrganizationWhatsAppTemplate,
  sendOrganizationWhatsAppText,
} from "@/features/tracking-chat/lib/providers/send-org-document";
import { normalizePhoneToMetaE164 } from "@/features/tracking-chat/lib/providers/adapters/meta-cloud/normalize-phone";
import { recordOutboundChatMessage } from "@/features/tracking-chat/lib/record-outbound-chat-message";
import { getPaymentSenderTrackingId } from "./sender-tracking";

// Aviso da régua por WhatsApp (spec 0115, RF-13). Número não oficial: texto livre. Número
// oficial: texto livre com a janela de 24h aberta (sem custo, mais flexível) e o modelo
// aprovado do aviso com ela fechada — a Meta recusa texto livre fora da janela.

export type DunningWhatsAppTemplate = {
  name: string;
  language: string;
  /** Já interpoladas, na ordem dos {{1}}, {{2}}… do corpo do modelo. */
  bodyParameters: string[];
  /** Variável da régua de cada parâmetro (ex.: "{{valor}}"), para o chat mostrar o que é cada valor. */
  parameterLabels: string[];
};

export type DunningWhatsAppResult =
  | { isSent: true; externalMessageId: string; trackingId: string; via: "text" | "template" }
  | { isSent: false; reason: string };

function toBrazilE164(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  return normalizePhoneToMetaE164(digits.length <= 11 ? `55${digits}` : digits);
}

/** O mesmo número aparece com e sem o 9º dígito (o `wa_id` antigo da Meta vem sem ele). */
function phoneCandidates(phone: string): string[] {
  const digits = phone.replace(/\D/g, "");
  const withNinth = toBrazilE164(digits);
  const candidates = new Set([digits, withNinth]);
  if (withNinth.length === 13 && withNinth.startsWith("55")) {
    candidates.add(`${withNinth.slice(0, 4)}${withNinth.slice(5)}`);
  }
  return [...candidates];
}

async function isCustomerWindowOpen(trackingId: string, phone: string): Promise<boolean> {
  const conversation = await prisma.conversation.findFirst({
    where: { trackingId, channel: "WHATSAPP", lead: { phone: { in: phoneCandidates(phone) } } },
    orderBy: { lastMessageAt: "desc" },
    select: { id: true },
  });
  if (!conversation) return false;
  const window = await getCustomerWindow(conversation.id);
  return window.withinWindow;
}

const CHAT_SENDER_NAME = "Régua de cobrança";

/**
 * Grava o aviso na conversa do cliente, no chat do número das cobranças, para a equipe ver o que saiu.
 * Só em lead que já existe no tracking e sem reabrir conversa finalizada: a régua se repete todo mês e
 * não pode encher o funil nem a lista de atendimento (spec 0115, D-10).
 * Melhor esforço: o aviso já foi entregue ao WhatsApp, falhar aqui não pode virar falha do envio.
 */
async function recordDunningInChat(params: {
  trackingId: string;
  phone: string;
  contactName: string | null;
  externalMessageId: string;
  body: string;
  entryId: string;
}) {
  try {
    await recordOutboundChatMessage({
      trackingId: params.trackingId,
      phone: toBrazilE164(params.phone),
      contactName: params.contactName,
      externalMessageId: params.externalMessageId,
      body: params.body,
      senderName: CHAT_SENDER_NAME,
      metadata: { source: "dunning", entryId: params.entryId },
      createLeadWithOrigin: null,
      shouldReopenFinished: false,
    });
  } catch (error) {
    console.warn("[dunning] aviso enviado, mas não gravado no chat", { entryId: params.entryId, error });
  }
}

function describeTemplateForChat(template: DunningWhatsAppTemplate): string {
  const lines = template.bodyParameters.map((value, index) => {
    const label = template.parameterLabels[index]?.replace(/[{}]/g, "").replace(/_/g, " ").trim();
    return `${label || `{{${index + 1}}}`}: ${value}`;
  });
  return `Modelo "${template.name}" enviado\n\n${lines.join("\n")}`;
}

export async function sendDunningWhatsApp(params: {
  organizationId: string;
  phone: string;
  text: string;
  template: DunningWhatsAppTemplate | null;
  contactName: string | null;
  entryId: string;
}): Promise<DunningWhatsAppResult> {
  const senderTrackingId = await getPaymentSenderTrackingId(params.organizationId);
  const sender = await findOrganizationSenderInstance(params.organizationId, senderTrackingId);

  // Fixa o envio no número que decidiu texto ou modelo: sem número configurado, outra busca podia achar outro.
  const sendingTrackingId = sender?.trackingId ?? senderTrackingId;
  const shouldUseTemplate =
    sender?.provider === "META_CLOUD" && !(await isCustomerWindowOpen(sender.trackingId, params.phone));

  if (!shouldUseTemplate) {
    const result = await sendOrganizationWhatsAppText({
      organizationId: params.organizationId,
      phone: params.phone,
      message: params.text,
      senderTrackingId: sendingTrackingId,
    });
    if (!result.isSent) return result;
    await recordDunningInChat({ ...params, trackingId: result.trackingId, externalMessageId: result.externalMessageId, body: params.text });
    return { ...result, via: "text" };
  }

  if (!params.template) return { isSent: false, reason: "meta_outside_window_without_template" };

  const result = await sendOrganizationWhatsAppTemplate({
    organizationId: params.organizationId,
    phone: params.phone,
    templateName: params.template.name,
    languageCode: params.template.language,
    bodyParameters: params.template.bodyParameters,
    senderTrackingId: sendingTrackingId,
  });
  if (!result.isSent) return result;
  await recordDunningInChat({
    ...params,
    trackingId: result.trackingId,
    externalMessageId: result.externalMessageId,
    body: describeTemplateForChat(params.template),
  });
  return { ...result, via: "template" };
}

/**
 * Mensagem logo depois do aviso (o código PIX sozinho), pelo mesmo número que enviou o aviso.
 * Só vale se o aviso saiu como texto livre.
 */
export async function sendDunningWhatsAppFollowUp(params: {
  organizationId: string;
  phone: string;
  text: string;
  contactName: string | null;
  entryId: string;
  senderTrackingId: string;
}) {
  const result = await sendOrganizationWhatsAppText({
    organizationId: params.organizationId,
    phone: params.phone,
    message: params.text,
    senderTrackingId: params.senderTrackingId,
  });
  if (result.isSent) {
    await recordDunningInChat({ ...params, trackingId: result.trackingId, externalMessageId: result.externalMessageId, body: params.text });
  }
  return result;
}
