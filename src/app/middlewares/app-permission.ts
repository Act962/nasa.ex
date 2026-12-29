import { PERMISSION_DENIED_MESSAGE } from "@/features/permissions/lib/permission-denied";
import { base } from "./base";
import { hasAppPermission } from "@/features/permissions/server/app-permission";
import type { PermissionAction } from "@/features/permissions/lib/app-permission-catalog";

// Usar depois de requiredAuthMiddleware + requireOrgMiddleware.
export function requireAppPermission(appKey: string, action: PermissionAction) {
  return base
    .$context<{ headers: Headers; user: { id: string }; org: { id: string } }>()
    .middleware(async ({ context, next, errors }) => {
      const isAllowed = await hasAppPermission(context.org.id, context.user.id, appKey, action);
      if (!isAllowed) {
        throw errors.FORBIDDEN({
          message: PERMISSION_DENIED_MESSAGE,
        });
      }
      return next();
    });
}
