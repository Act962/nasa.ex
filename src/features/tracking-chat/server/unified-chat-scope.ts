import "server-only";
import prisma from "@/lib/prisma";
import { isTrackingMember } from "./conversation-access";
import { isAppViewAllowed } from "@/features/permissions/lib/app-view-keys";
import { permissionsForApp, resolveOrgPermissions } from "@/features/permissions/server/resolve-org-permissions";

// Funis da visão "Todas as empresas" do chat (spec 0160, RF-2): empresas de que a pessoa é
// membro e onde tem "Ver" no Chat; dentro delas, os funis não arquivados em que ela participa.

export interface UnifiedChatTracking {
  id: string;
  name: string;
  organization: { id: string; name: string; logo: string | null };
}

async function listChatOrganizationIds(userId: string, onlyOrganizationId?: string): Promise<string[]> {
  const memberships = await prisma.member.findMany({
    where: { userId, ...(onlyOrganizationId && { organizationId: onlyOrganizationId }) },
    select: { organizationId: true },
  });
  const allowed = await Promise.all(
    memberships.map(async ({ organizationId }) => {
      const resolved = await resolveOrgPermissions(userId, organizationId);
      const canViewChat =
        !!resolved && isAppViewAllowed("nasachat", (appKey) => permissionsForApp(resolved, appKey).canView);
      return canViewChat ? organizationId : null;
    }),
  );
  return allowed.filter((organizationId): organizationId is string => organizationId !== null);
}

/** `onlyOrganizationId` limita a uma empresa ("Todos os funis") sem calcular a permissão das outras. */
export async function listUnifiedChatTrackings(
  userId: string,
  onlyOrganizationId?: string,
): Promise<UnifiedChatTracking[]> {
  const organizationIds = await listChatOrganizationIds(userId, onlyOrganizationId);
  if (organizationIds.length === 0) return [];
  return prisma.tracking.findMany({
    where: {
      organizationId: { in: organizationIds },
      isArchived: false,
      participants: { some: { userId } },
    },
    select: { id: true, name: true, organization: { select: { id: true, name: true, logo: true } } },
    orderBy: [{ organization: { name: "asc" } }, { name: "asc" }],
  });
}

/**
 * Funis de uma consulta da lista: o funil pedido (se a pessoa for membro), os da visão
 * "Todas as empresas" ou os da empresa ativa ("Todos os funis"). `null` = não encontrado.
 */
export async function resolveChatListTrackingIds(
  userId: string,
  scope: {
    trackingId?: string;
    allOrganizations?: boolean;
    allTrackings?: boolean;
    excludedOrganizationIds?: string[];
  },
  activeOrganizationId: string | null | undefined,
): Promise<string[] | null> {
  if (scope.allOrganizations) {
    const excludedOrganizationIds = new Set(scope.excludedOrganizationIds ?? []);
    return (await listUnifiedChatTrackings(userId))
      .filter((tracking) => !excludedOrganizationIds.has(tracking.organization.id))
      .map((tracking) => tracking.id);
  }
  if (scope.allTrackings) {
    if (!activeOrganizationId) return null;
    return (await listUnifiedChatTrackings(userId, activeOrganizationId)).map((tracking) => tracking.id);
  }
  if (!scope.trackingId) return null;
  return (await isTrackingMember(scope.trackingId, userId)) ? [scope.trackingId] : null;
}
