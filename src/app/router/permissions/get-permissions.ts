import { base } from "@/app/middlewares/base";
import { requiredAuthMiddleware } from "@/app/middlewares/auth";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import prisma from "@/lib/prisma";
import { loadMemberAppOverrides, loadOrgMemberOverrides } from "@/features/permissions/server/member-overrides";

// A matriz mora em src/features/permissions/lib/app-permission-catalog.ts —
// a tela, o gate das procedures e o gate das ações do Astro leem a mesma.
// Importado uma vez e reexportado a partir das ligações locais: `export ...
// from` junto de um `import ... from` do mesmo módulo deixava as constantes
// indefinidas em runtime, e a tela de permissões respondia 500.
import {
  ALL_APPS,
  APPS_WITH_EXTENDED_ACTIONS,
  DEFAULT_PERMISSIONS,
  EXTENDED_ACTIONS_BY_APP,
  getDefaultAppPermissions,
  isFullAccessRole,
  ALL_RESOURCES,
  appKeyOf,
  getDefaultResourcePermissions,
  NASA_ROLES,
  ROLE_COLORS,
  ROLE_LABELS,
  type AppPermissions,
  type NasaRole,
} from "@/features/permissions/lib/app-permission-catalog";

export {
  ALL_APPS,
  NASA_ROLES,
  ROLE_LABELS,
  ROLE_COLORS,
  DEFAULT_PERMISSIONS,
  APPS_WITH_EXTENDED_ACTIONS,
};
export type { NasaRole, AppPermissions };

export const getPermissions = base
  .use(requiredAuthMiddleware)
  .use(requireOrgMiddleware)
  .handler(async ({ context }) => {
    const orgId = context.org.id;

    // Get members with user info and stars consumed (from StarTransaction)
    const members = await prisma.member.findMany({
      where: { organizationId: orgId },
      include: { user: { select: { id: true, name: true, email: true, image: true, createdAt: true } } },
      orderBy: { createdAt: "asc" },
    });

    // (Removido) Antes buscávamos as últimas 200 starTransactions aqui pra
    // popular o card "Consumo de Stars" na aba Permissões. O card foi movido
    // pro popup "Histórico de consumo" do widget de Stars no header, que
    // chama `stars.listTransactions` direto.

    // Fetch existing permission overrides
    const dbPerms = await prisma.orgPermission.findMany({
      where: { organizationId: orgId },
    });

    // Build permission matrix: role → appKey → permissions
    // `canApprove`/`canPay` ficam no payload independente do app — o cliente
    // decide se renderiza/usa baseado em APPS_WITH_EXTENDED_ACTIONS.
    const matrix: Record<string, Record<string, AppPermissions>> = {};
    for (const role of NASA_ROLES) {
      matrix[role] = {};
      for (const app of ALL_APPS) {
        // Master e Moderador sempre podem tudo: linha antiga no banco não vale para eles (spec 0201).
        const override = isFullAccessRole(role) ? undefined : dbPerms.find((p) => p.role === role && p.appKey === app.key);
        matrix[role][app.key] = override
          ? {
              canView:    override.canView,
              canCreate:  override.canCreate,
              canEdit:    override.canEdit,
              canDelete:  override.canDelete,
              canApprove: override.canApprove,
              canPay:     override.canPay,
            }
          : getDefaultAppPermissions(role, app.key);
      }
      // Recursos (spec 0201): exceção do papel no recurso ou, sem ela, o que vale para o app.
      for (const resource of ALL_RESOURCES) {
        const resourceOverride = isFullAccessRole(role) ? undefined : dbPerms.find((p) => p.role === role && p.appKey === resource.key);
        matrix[role][resource.key] = resourceOverride
          ? {
              canView:    resourceOverride.canView,
              canCreate:  resourceOverride.canCreate,
              canEdit:    resourceOverride.canEdit,
              canDelete:  resourceOverride.canDelete,
              canApprove: resourceOverride.canApprove,
              canPay:     resourceOverride.canPay,
            }
          : isFullAccessRole(role) || dbPerms.some((p) => p.role === role && p.appKey === appKeyOf(resource.key))
            ? { ...matrix[role][appKeyOf(resource.key)] }
            : getDefaultResourcePermissions(role, resource.key);
      }
    }

    // Exceções por pessoa (spec 0152): o Master recebe as de todos, para editar; os demais, só as próprias.
    const callerRole = members.find((member) => member.userId === context.user.id)?.role;
    const isCallerMaster = isFullAccessRole(callerRole);
    const memberOverrides = isCallerMaster ? await loadOrgMemberOverrides(orgId) : {};
    const myOverrides = isCallerMaster ? {} : await loadMemberAppOverrides(orgId, context.user.id);

    // Recent activity log
    const logs = await prisma.orgActivityLog.findMany({
      where: { organizationId: orgId },
      orderBy: { createdAt: "desc" },
      take: 50,
    });

    return {
      members: members.map((m) => ({
        id: m.id,
        userId: m.userId,
        role: m.role,
        roleLabel: ROLE_LABELS[m.role] ?? m.role,
        createdAt: m.createdAt,
        user: m.user,
      })),
      apps: ALL_APPS,
      roles: NASA_ROLES,
      roleLabels: ROLE_LABELS,
      roleColors: ROLE_COLORS,
      matrix,
      memberOverrides,
      myOverrides,
      // Sinaliza pra UI quais appKeys mostram as colunas extra (Aprovar/Pagar).
      // Hoje só "financeiro"; UI usa pra renderizar 6 colunas (vs 4 default).
      extendedActionApps: Array.from(APPS_WITH_EXTENDED_ACTIONS),
      extendedActionsByApp: EXTENDED_ACTIONS_BY_APP,
      starsBalance: (context.org as any).starsBalance ?? 0,
      logs: logs.map((l) => ({
        id: l.id,
        userId: l.userId,
        userName: l.userName,
        userEmail: l.userEmail,
        action: l.action,
        resource: l.resource,
        createdAt: l.createdAt,
        metadata: l.metadata,
      })),
    };
  });
