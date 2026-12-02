import "server-only";
import prisma from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";

/**
 * Janela de 24h de atendimento da Meta: texto livre e mídia só são aceitos até
 * 24h depois da última mensagem do lead. Fora dela, só template aprovado.
 */

export const CUSTOMER_WINDOW_MS = 24 * 60 * 60 * 1000;

/** Mesmo valor de `CATALOG_ORDER_MESSAGE_PREFIX` (nerp-catalog/lib/order-channel.ts). */
const CATALOG_ORDER_MESSAGE_ID_PREFIX = "nerp-order-";

export interface CustomerWindow {
  readonly withinWindow: boolean;
  readonly lastInboundAt: Date | null;
  readonly expiresAt: Date | null;
}

/**
 * Só vale o que chegou pelo WhatsApp: resposta pelo portal In-Chat e conversa de Instagram/Facebook não abrem a janela
 * da Meta, e o pedido do Catálogo online entra como mensagem do cliente sem ter vindo do WhatsApp.
 */
function inboundThatOpensWindow(conversation: Prisma.ConversationWhereInput): Prisma.MessageWhereInput {
  return {
    fromMe: false,
    viaInChat: false,
    conversation: { ...conversation, channel: "WHATSAPP" },
    NOT: { messageId: { startsWith: CATALOG_ORDER_MESSAGE_ID_PREFIX } },
  };
}

async function windowFromLastInbound(where: Prisma.MessageWhereInput): Promise<CustomerWindow> {
  const lastInbound = await prisma.message.findFirst({
    where,
    orderBy: { createdAt: "desc" },
    select: { createdAt: true },
  });

  const lastInboundAt = lastInbound?.createdAt ?? null;
  const expiresAt = lastInboundAt
    ? new Date(lastInboundAt.getTime() + CUSTOMER_WINDOW_MS)
    : null;
  const withinWindow = expiresAt ? expiresAt.getTime() > Date.now() : false;

  return { withinWindow, lastInboundAt, expiresAt };
}

export async function getCustomerWindow(
  conversationId: string,
): Promise<CustomerWindow> {
  return windowFromLastInbound({ ...inboundThatOpensWindow({}), conversationId });
}

/**
 * Janela de um telefone com o número do funil: a última mensagem que ele mandou em qualquer conversa do funil. A
 * janela é do telefone, não do lead: um mesmo número pode ter mais de um lead (ou o lead da conversa foi trocado).
 * `phoneVariants` traz as formas em que o telefone pode estar gravado (com e sem o 9º dígito).
 */
export async function getCustomerWindowForPhone(params: {
  trackingId: string;
  phoneVariants: readonly string[];
}): Promise<CustomerWindow> {
  if (params.phoneVariants.length === 0) return { withinWindow: false, lastInboundAt: null, expiresAt: null };
  return windowFromLastInbound(
    inboundThatOpensWindow({ trackingId: params.trackingId, lead: { phone: { in: [...params.phoneVariants] } } }),
  );
}
