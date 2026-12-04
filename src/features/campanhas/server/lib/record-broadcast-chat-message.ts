import "server-only";
import prisma from "@/lib/prisma";
import { recordOutboundChatMessage } from "@/features/tracking-chat/lib/record-outbound-chat-message";
import { renderTemplateText } from "../../lib/template-variables";

/**
 * Espelha no chat do tracking o template que a campanha acabou de enviar
 * (spec 0052): acha ou cria o lead e a conversa do número e grava a mensagem
 * `fromMe` com o `wamid`, pra que o status (entregue/lido) e a resposta do
 * contato caiam na mesma conversa. Best-effort — nunca derruba o disparo.
 */

export interface BroadcastTemplateTexts {
  readonly headerText: string | null;
  readonly bodyText: string;
}

export interface RecordBroadcastChatMessageInput {
  readonly trackingId: string;
  readonly broadcastId: string;
  readonly broadcastName: string;
  readonly templateName: string;
  readonly templateTexts: BroadcastTemplateTexts;
  readonly recipient: {
    readonly id: string;
    readonly leadId: string | null;
    readonly name: string | null;
  };
  readonly sent: {
    readonly wamid: string;
    readonly waId: string;
    readonly headerParameters: string[];
    readonly bodyParameters: string[];
  };
}

export function renderBroadcastChatBody(
  templateTexts: BroadcastTemplateTexts,
  headerParameters: ReadonlyArray<string>,
  bodyParameters: ReadonlyArray<string>,
): string {
  const header = templateTexts.headerText
    ? renderTemplateText(templateTexts.headerText, headerParameters)
    : null;
  const body = renderTemplateText(templateTexts.bodyText, bodyParameters);
  return header ? `${header}\n\n${body}` : body;
}

export async function recordBroadcastChatMessage(
  input: RecordBroadcastChatMessageInput,
): Promise<void> {
  const { sent } = input;
  await recordOutboundChatMessage({
    trackingId: input.trackingId,
    phone: sent.waId,
    contactName: input.recipient.name,
    externalMessageId: sent.wamid,
    body: renderBroadcastChatBody(input.templateTexts, sent.headerParameters, sent.bodyParameters),
    senderName: `Campanha · ${input.broadcastName}`,
    metadata: {
      source: "broadcast",
      broadcastId: input.broadcastId,
      templateName: input.templateName,
    },
    createLeadWithOrigin: "CAMPANHA",
    onLeadResolved: async (leadId) => {
      if (input.recipient.leadId) return;
      await prisma.broadcastRecipient.update({
        where: { id: input.recipient.id },
        data: { leadId },
      });
    },
  });
}
