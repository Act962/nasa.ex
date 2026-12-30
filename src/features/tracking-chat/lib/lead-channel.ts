import "server-only";
import prisma from "@/lib/prisma";

/**
 * Funil dono do número por onde o lead conversa. O lead muda de funil, mas a conversa (única por lead) fica no do
 * WhatsApp: enviar ou procurar a conversa pelo funil do lead deixa quem foi movido sem resposta (spec 0139, CB-20).
 */
export async function findConversationTrackingId(leadId: string): Promise<string | null> {
  const conversation = await prisma.conversation.findUnique({ where: { leadId }, select: { trackingId: true } });
  return conversation?.trackingId ?? null;
}
