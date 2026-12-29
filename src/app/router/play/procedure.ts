import { requiredAuthMiddleware } from "@/app/middlewares/auth";
import { base } from "@/app/middlewares/base";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import { requireAppPermission } from "@/app/middlewares/app-permission";
import type { PermissionAction } from "@/features/permissions/lib/app-permission-catalog";
import { PLAY_APP_KEY } from "@/features/play/lib/play-constants";

// Painel do Órbita Play (spec 0204, RS-1): logado, empresa ativa e permissão do app.
export function playProcedure(action: PermissionAction) {
  return base.use(requiredAuthMiddleware).use(requireOrgMiddleware).use(requireAppPermission(PLAY_APP_KEY, action));
}
