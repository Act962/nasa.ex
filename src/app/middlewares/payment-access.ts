import { PERMISSION_DENIED_MESSAGE } from "@/features/permissions/lib/permission-denied";
import { base } from "./base";
import {
  type PaymentResource,
  type PaymentAction,
  resolveEffectivePermissions,
  resolveEntryRules,
  isEntryScopeRestricted,
  type PaymentEntryRules,
} from "@/features/payment/lib/permissions";
import { ensureOrgOwnerPaymentAccess } from "@/features/payment/server/ensure-payment-access";

/**
 * Middleware de enforcement do PaymentAccess.
 *
 * Aplica-se DEPOIS de requiredAuthMiddleware + requireOrgMiddleware. Faz três
 * coisas:
 *
 * 1. Garante que existe um registro PaymentAccess autorizado para o
 *    {user, org} atual. Quem não está na whitelist é bloqueado — nem
 *    desenvolvedores veem dados financeiros sem registro explícito. A exceção
 *    é o owner da empresa, autoprovisionado pela spec 0007 para nunca ficar
 *    trancado fora do próprio financeiro.
 *
 * 2. Resolve permissões efetivas combinando `role` + `permissions` override
 *    (JSON por recurso). Se o recurso/action solicitado não estiver permitido,
 *    THROW FORBIDDEN.
 *
 * 3. Injeta `paymentAccess` no contexto para as procedures usarem (ex.: saber
 *    se é OWNER para mostrar UI de governança).
 */
export function requirePaymentAccess(
  resource: PaymentResource,
  action: PaymentAction,
) {
  return base.middleware(async ({ context, next, errors }) => {
    const ctx = context as typeof context & {
      user?: { id: string; name?: string | null; email?: string | null; image?: string | null };
      org?: { id: string };
    };

    if (!ctx.user?.id || !ctx.org?.id) {
      throw errors.UNAUTHORIZED({ message: "Sessão/organização inválida" });
    }

    const access = await ensureOrgOwnerPaymentAccess(ctx.user, ctx.org.id);

    if (!access || !access.isAuthorized) {
      throw errors.FORBIDDEN({
        message: PERMISSION_DENIED_MESSAGE,
      });
    }

    // Mesma matriz que `resolvePaymentPermissions` (usada pelas tools do
    // Astro) — spec 0014, RF-1. Só o `access` bruto segue no contexto porque
    // as procedures leem `role`/`isAuthorized` dele.
    const effective = resolveEffectivePermissions(access.role, access.permissions);
    const allowed = effective[resource]?.[action] ?? false;

    if (!allowed) {
      throw errors.FORBIDDEN({
        message: PERMISSION_DENIED_MESSAGE,
      });
    }

    // Painel e contas mostram números da empresa inteira: escopo restrito não vê, mesmo que o campo esteja ligado (spec 0165).
    const entryRules = resolveEntryRules(access.permissions);
    if ((resource === "dashboard" || resource === "accounts") && action === "view" && isEntryScopeRestricted(entryRules)) {
      throw errors.FORBIDDEN({ message: "Seu acesso ao Financeiro vale só para os seus lançamentos." });
    }

    return next({
      context: {
        paymentAccess: access,
        // Escopo e tipos dos lançamentos (spec 0165): as rotas filtram com `paymentEntryScopeWhere`.
        paymentEntryRules: entryRules,
      },
    });
  });
}

/**
 * Telas que mostram a empresa inteira (extrato, conciliação, caixa de entrada, cobranças, contábil):
 * quem só vê os próprios lançamentos ou um tipo só não entra (spec 0165, CB-8). Usar depois de `requirePaymentAccess`.
 */
export function requireFullEntryScope() {
  return base.middleware(async ({ context, next, errors }) => {
    const rules = (context as { paymentEntryRules?: PaymentEntryRules }).paymentEntryRules;
    if (!rules || isEntryScopeRestricted(rules)) {
      throw errors.FORBIDDEN({ message: "Seu acesso ao Financeiro vale só para os seus lançamentos." });
    }
    return next();
  });
}
