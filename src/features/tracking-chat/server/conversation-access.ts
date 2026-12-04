import "server-only";
import prisma from "@/lib/prisma";

// Acesso ao chat pela empresa dona do funil, não pela empresa ativa (spec 0160, D-3).
// Quem não é membro recebe o mesmo "não encontrado" de um id inexistente.

export async function isConversationMember(conversationId: string, userId: string): Promise<boolean> {
  const conversation = await prisma.conversation.findFirst({
    where: { id: conversationId, tracking: { organization: { members: { some: { userId } } } } },
    select: { id: true },
  });
  return Boolean(conversation);
}

export async function isTrackingMember(trackingId: string, userId: string): Promise<boolean> {
  const tracking = await prisma.tracking.findFirst({
    where: { id: trackingId, organization: { members: { some: { userId } } } },
    select: { id: true },
  });
  return Boolean(tracking);
}

export async function isLeadMember(leadId: string, userId: string): Promise<boolean> {
  const lead = await prisma.lead.findFirst({
    where: { id: leadId, tracking: { organization: { members: { some: { userId } } } } },
    select: { id: true },
  });
  return Boolean(lead);
}

export async function isOrganizationMember(organizationId: string, userId: string): Promise<boolean> {
  const membership = await prisma.member.findFirst({ where: { organizationId, userId }, select: { id: true } });
  return Boolean(membership);
}
