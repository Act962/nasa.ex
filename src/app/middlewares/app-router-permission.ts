import { PERMISSION_DENIED_MESSAGE } from "@/features/permissions/lib/permission-denied";
import { auth } from "@/lib/auth";
import { base } from "./base";
import { hasAppPermission } from "@/features/permissions/server/app-permission";
import { resolveProcedureAction } from "@/features/permissions/lib/procedure-action";
import type { PermissionAction } from "@/features/permissions/lib/app-permission-catalog";

type AppRouterGuardOptions = {
  // Trechos de path que não passam por esta chave (ex.: rotas públicas ou
  // procedures que já checam outra chave da matriz).
  skipPathSegments?: string[];
};

// Aplica a matriz de Permissões a um router inteiro. Roda antes dos
// middlewares de cada procedure, então resolve a sessão por conta própria;
// sem sessão ou sem org ativa, deixa a procedure decidir (rotas públicas).
export function appRouterPermission(appKey: string, options: AppRouterGuardOptions = {}) {
  const skipSegments = new Set(options.skipPathSegments ?? []);
  return base.middleware(async ({ context, next, path, errors }) => {
    if (path.some((segment) => skipSegments.has(segment) || segment.toLowerCase().includes("public"))) {
      return next();
    }
    const sessionData = await auth.api.getSession({ headers: context.headers });
    const organizationId = sessionData?.session.activeOrganizationId;
    if (!sessionData?.user || !organizationId) return next();

    const action = resolveProcedureAction(path[path.length - 1] ?? "");
    const isAllowed = await hasAppPermission(organizationId, sessionData.user.id, appKey, action);
    if (!isAllowed) {
      throw errors.FORBIDDEN({
        message: PERMISSION_DENIED_MESSAGE,
      });
    }
    return next();
  });
}

export type ResourcePermissionMap = Record<string, [resourceKey: string, action: PermissionAction]>;

// Confere recursos de um app por procedure (spec 0201, Etapa 2): só as procedures listadas, pelo nome dentro
// do router. As demais seguem como antes. Sem sessão ou org ativa, deixa a procedure decidir (rotas públicas).
export function resourceRouterPermission(permissionByProcedure: ResourcePermissionMap) {
  return base.middleware(async ({ context, next, path, errors }) => {
    const procedureName = path.slice(1).join(".");
    const requirement = permissionByProcedure[procedureName];
    if (!requirement) return next();
    const sessionData = await auth.api.getSession({ headers: context.headers });
    const organizationId = sessionData?.session.activeOrganizationId;
    if (!sessionData?.user || !organizationId) return next();

    const [resourceKey, action] = requirement;
    const isAllowed = await hasAppPermission(organizationId, sessionData.user.id, resourceKey, action);
    if (!isAllowed) {
      throw errors.FORBIDDEN({
        message: PERMISSION_DENIED_MESSAGE,
      });
    }
    return next();
  });
}
