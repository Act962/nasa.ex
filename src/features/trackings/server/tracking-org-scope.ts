import "server-only";
import prisma from "@/lib/prisma";

// Escopo das rotas da tela do Tracking: id de outra empresa responde como inexistente (NOT_FOUND).

export const ORG_MANAGER_ROLES = ["owner", "admin", "moderador"];
export const TRACKING_VIEW_ONLY_MESSAGE = "Você só pode ver este funil, não mudar a estrutura dele.";

export const findOrgTracking = (trackingId: string, organizationId: string) =>
  prisma.tracking.findFirst({ where: { id: trackingId, organizationId }, select: { id: true, organizationId: true } });

/** Só leitura: aceita qualquer empresa da pessoa, não só a ativa, porque o chat mostra leads de várias empresas. */
export const findReadableTracking = (trackingId: string, userId: string) =>
  prisma.tracking.findFirst({
    where: {
      id: trackingId,
      OR: [{ organization: { members: { some: { userId } } } }, { participants: { some: { userId } } }],
    },
  });

export const ADD_PARTICIPANT_FORBIDDEN_MESSAGE = "Só o dono ou um administrador do funil adiciona participantes.";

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
  prisma.winLossReason.findFirst({ where: { id: reasonId, tracking: { organizationId } }, select: { id: true, trackingId: true } });

/** Dono, administrador ou moderador da empresa: vê todos os funis dela e pode entrar neles (spec 0190). */
export async function isOrgManager(userId: string, organizationId: string): Promise<boolean> {
  const member = await prisma.member.findUnique({ where: { userId_organizationId: { userId, organizationId } }, select: { role: true } });
  return !!member && ORG_MANAGER_ROLES.includes(member.role);
}

async function loadTrackingRoles(trackingId: string, userId: string, organizationId: string) {
  const [participant, member] = await Promise.all([
    prisma.trackingParticipant.findUnique({ where: { userId_trackingId: { userId, trackingId } }, select: { role: true } }),
    prisma.member.findUnique({ where: { userId_organizationId: { userId, organizationId } }, select: { role: true } }),
  ]);
  return { participantRole: participant?.role, isOrgManager: !!member && ORG_MANAGER_ROLES.includes(member.role) };
}

/** Dono ou administrador do funil, ou dono/administrador/moderador da empresa. */
export async function canManageTracking(trackingId: string, userId: string, organizationId: string): Promise<boolean> {
  const { participantRole, isOrgManager } = await loadTrackingRoles(trackingId, userId, organizationId);
  return participantRole === "OWNER" || participantRole === "ADMIN" || isOrgManager;
}

/** Participante que não é só leitor, ou dono/administrador/moderador da empresa: o que a tela deixa mexer em colunas, motivos e aparência. */
export async function canEditTracking(trackingId: string, userId: string, organizationId: string): Promise<boolean> {
  const { participantRole, isOrgManager } = await loadTrackingRoles(trackingId, userId, organizationId);
  return (!!participantRole && participantRole !== "VIEWER") || isOrgManager;
}
