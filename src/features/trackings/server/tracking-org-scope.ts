import "server-only";
import prisma from "@/lib/prisma";

// Escopo das rotas da tela do Tracking: id de outra empresa responde como inexistente (NOT_FOUND).

export const ORG_MANAGER_ROLES = ["owner", "admin", "moderador"];

export const findOrgTracking = (trackingId: string, organizationId: string) =>
  prisma.tracking.findFirst({ where: { id: trackingId, organizationId }, select: { id: true, organizationId: true } });

export const findOrgStatus = (statusId: string, organizationId: string) =>
  prisma.status.findFirst({ where: { id: statusId, tracking: { organizationId } }, select: { id: true, trackingId: true } });

/** Rotas de lead seguem a regra da tela (participar do funil), não a empresa ativa: o chat mostra leads de várias empresas. */
export async function isLeadTrackingParticipant(leadId: string, userId: string): Promise<boolean> {
  const lead = await prisma.lead.findFirst({
    where: { id: leadId, tracking: { participants: { some: { userId } } } },
    select: { id: true },
  });
  return !!lead;
}

export const findOrgTag = (tagId: string, organizationId: string) =>
  prisma.tag.findFirst({ where: { id: tagId, organizationId } });

export const findOrgTagGroup = (tagGroupId: string, organizationId: string) =>
  prisma.tagGroup.findFirst({ where: { id: tagGroupId, organizationId }, include: { _count: { select: { tags: true } } } });

export const findOrgReason = (reasonId: string, organizationId: string) =>
  prisma.winLossReason.findFirst({ where: { id: reasonId, tracking: { organizationId } }, select: { id: true } });

/** Dono ou administrador do funil, ou dono/administrador/moderador da empresa. */
export async function canManageTracking(trackingId: string, userId: string, organizationId: string): Promise<boolean> {
  const [participant, member] = await Promise.all([
    prisma.trackingParticipant.findUnique({ where: { userId_trackingId: { userId, trackingId } }, select: { role: true } }),
    prisma.member.findUnique({ where: { userId_organizationId: { userId, organizationId } }, select: { role: true } }),
  ]);
  if (participant?.role === "OWNER" || participant?.role === "ADMIN") return true;
  return !!member && ORG_MANAGER_ROLES.includes(member.role);
}
