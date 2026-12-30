import "server-only";
import prisma from "@/lib/prisma";
import { Prisma } from "@/generated/prisma/client";

// A conversa acompanha o número em que o cliente escreve (spec 0214). `Conversation.trackingId` é o funil do número
// da vez; `previousTrackingIds`, os números por onde ela já passou, para o cliente ser reconhecido ao voltar a eles.

type NumberRef = { remoteJid: string; trackingId: string };

/** Lead da conversa que está neste número, ou que já passou por ele e está em outro funil da mesma empresa. */
export async function findLeadIdByNumber({ remoteJid, trackingId }: NumberRef): Promise<string | null> {
  const current = await prisma.conversation.findUnique({
    where: { remoteJid_trackingId: { remoteJid, trackingId } },
    select: { leadId: true },
  });
  if (current) return current.leadId;
  const tracking = await prisma.tracking.findUnique({ where: { id: trackingId }, select: { organizationId: true } });
  if (!tracking) return null;
  const previous = await prisma.conversation.findFirst({
    where: { remoteJid, previousTrackingIds: { has: trackingId }, tracking: { organizationId: tracking.organizationId } },
    orderBy: { lastMessageAt: "desc" },
    select: { leadId: true },
  });
  return previous?.leadId ?? null;
}

/** Quem escreveu para este número: o lead do funil pelo telefone ou, se foi movido, o dono da conversa. */
export async function findLeadWhoWrote(params: { phone: string; trackingId: string }): Promise<{ id: string; conversationId: string } | null> {
  const select = { id: true, conversation: { select: { id: true } } } satisfies Prisma.LeadSelect;
  const lead = await prisma.lead.findUnique({ where: { phone_trackingId: params }, select });
  if (lead?.conversation) return { id: lead.id, conversationId: lead.conversation.id };
  const movedLeadId = await findLeadIdByNumber({ remoteJid: `${params.phone}@s.whatsapp.net`, trackingId: params.trackingId });
  const movedLead = movedLeadId ? await prisma.lead.findUnique({ where: { id: movedLeadId }, select }) : null;
  return movedLead?.conversation ? { id: movedLead.id, conversationId: movedLead.conversation.id } : null;
}

export function withPreviousNumber(conversation: { trackingId: string; previousTrackingIds: string[] }, nextTrackingId: string): string[] {
  return [...new Set([...conversation.previousTrackingIds, conversation.trackingId])].filter((trackingId) => trackingId !== nextTrackingId);
}

/**
 * O cliente escreveu por outro número: a conversa passa para ele e as respostas saem por ali. Devolve se mudou.
 * Se outra conversa já ocupa esse telefone neste número (lead com telefone editado), nada muda.
 */
export async function moveConversationToNumber(params: { conversationId: string; trackingId: string }): Promise<boolean> {
  const conversation = await prisma.conversation.findUnique({
    where: { id: params.conversationId },
    select: { trackingId: true, previousTrackingIds: true },
  });
  if (!conversation || conversation.trackingId === params.trackingId) return false;
  try {
    const { count } = await prisma.conversation.updateMany({
      where: { id: params.conversationId, trackingId: conversation.trackingId },
      data: { trackingId: params.trackingId, previousTrackingIds: withPreviousNumber(conversation, params.trackingId) },
    });
    return count > 0;
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      console.warn("[conversation-number] telefone já tem outra conversa neste número", params);
      return false;
    }
    throw error;
  }
}
