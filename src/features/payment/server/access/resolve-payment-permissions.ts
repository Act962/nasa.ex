import "server-only";

import {
  ensureOrgOwnerPaymentAccess,
  type PaymentAccessActor,
} from "@/features/payment/server/ensure-payment-access";
import {
  resolveEffectivePermissions,
  type PaymentAction,
  type PaymentPermissionMatrix,
  type PaymentResource,
  type PaymentEntryRules,
  resolveEntryRules,
  isEntryScopeRestricted,
} from "@/features/payment/lib/permissions";

// Uma única resposta para "este usuário pode fazer X no financeiro desta org?"
// — o middleware oRPC, as rotas REST de anexo e as tools do Astro leem daqui,
// para que UI, API e assistente nunca discordem sobre quem tem acesso.

export interface ResolvedPaymentPermissions {
  accessId: string;
  role: "VIEWER" | "EDITOR" | "ADMIN" | "OWNER";
  permissions: PaymentPermissionMatrix;
  /** Escopo e tipos dos lançamentos (spec 0165). */
  entryRules: PaymentEntryRules;
}

export async function resolvePaymentPermissions(
  actor: PaymentAccessActor,
  organizationId: string,
): Promise<ResolvedPaymentPermissions | null> {
  const access = await ensureOrgOwnerPaymentAccess(actor, organizationId);
  if (!access || !access.isAuthorized) return null;
  return {
    accessId: access.id,
    role: access.role,
    permissions: resolveEffectivePermissions(access.role, access.permissions),
    entryRules: resolveEntryRules(access.permissions),
  };
}

export function isPaymentActionAllowed(
  resolved: ResolvedPaymentPermissions | null,
  resource: PaymentResource,
  action: PaymentAction,
): boolean {
  return resolved?.permissions[resource]?.[action] ?? false;
}

/**
 * Empresas, entre `organizationIds`, em que o usuário vê os números da empresa inteira no Financeiro:
 * "ver painel" e sem restrição de escopo/tipo (spec 0165, RF-8). Usado por telas fora do Financeiro (Insights).
 */
export async function filterOrgsWithFullFinanceView(actor: PaymentAccessActor, organizationIds: string[]): Promise<string[]> {
  const checks = await Promise.all(
    organizationIds.map(async (organizationId) => {
      const resolved = await resolvePaymentPermissions(actor, organizationId);
      const canSeeCompany = !!resolved && resolved.permissions.dashboard.view && !isEntryScopeRestricted(resolved.entryRules);
      return canSeeCompany ? organizationId : null;
    }),
  );
  return checks.filter((organizationId): organizationId is string => organizationId !== null);
}
