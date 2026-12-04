import "server-only";
import prisma from "@/lib/prisma";
import type { AgentContext } from "@/features/astro/server/agents/types";
import {
  isPaymentActionAllowed,
  resolvePaymentPermissions,
  type ResolvedPaymentPermissions,
} from "@/features/payment/server/access/resolve-payment-permissions";
import { isEntryScopeRestricted, isEntryTypeAllowed, type PaymentAction, type PaymentResource } from "@/features/payment/lib/permissions";
import type { Prisma } from "@/generated/prisma/client";
import { paymentEntryScopeWhere } from "@/features/payment/server/access/entry-scope";
import { astroDenialFor } from "@/features/astro/lib/permission-denial";

// Gate de permissão das tools financeiras (spec 0014, RF-1/D-4): a mesma
// matriz do middleware oRPC. Resolvido uma vez por request e cacheado no ctx.

type AccessCache = WeakMap<AgentContext, Promise<ResolvedPaymentPermissions | null>>;
const accessCache: AccessCache = new WeakMap();

async function loadPermissions(ctx: AgentContext) {
  let cached = accessCache.get(ctx);
  if (!cached) {
    cached = (async () => {
      const user = await prisma.user.findUnique({
        where: { id: ctx.userId },
        select: { id: true, name: true, email: true, image: true },
      });
      if (!user) return null;
      return resolvePaymentPermissions(user, ctx.organizationId);
    })();
    accessCache.set(ctx, cached);
  }
  return cached;
}

export type FinanceAccessResult = { ok: true } | { ok: false; error: string };

const RESTRICTED_SCOPE_DENIAL =
  "Seu acesso ao Financeiro vale só para os seus lançamentos. Posso listar ou registrar os seus; saldos, relatórios e lançamentos da empresa ficam com quem tem acesso completo.";

/**
 * `scopeAware`: a ferramenta aplica o escopo do usuário (`loadPaymentEntryScopeWhere`) ou não mostra lançamentos.
 * Sem isso, quem só vê os próprios lançamentos é recusado (spec 0165): ferramenta nova nasce segura.
 */
export async function assertPaymentToolAccess(
  ctx: AgentContext,
  resource: PaymentResource,
  action: PaymentAction,
  options: { scopeAware?: boolean } = {},
): Promise<FinanceAccessResult> {
  const resolved = await loadPermissions(ctx);
  if (!resolved || !isPaymentActionAllowed(resolved, resource, action)) {
    return { ok: false, error: astroDenialFor(action) };
  }
  if (!options.scopeAware && isEntryScopeRestricted(resolved.entryRules)) {
    return { ok: false, error: RESTRICTED_SCOPE_DENIAL };
  }
  return { ok: true };
}

/** Pedaço do `where` dos lançamentos que o usuário pode ver (spec 0165). */
export async function loadPaymentEntryScopeWhere(ctx: AgentContext): Promise<Prisma.PaymentEntryWhereInput> {
  const resolved = await loadPermissions(ctx);
  return resolved ? paymentEntryScopeWhere(resolved.entryRules, ctx.userId) : { id: { in: [] } };
}


/** Pode lançar este tipo e, se já vier pago, dar baixa? `null` = pode; texto = motivo da recusa (spec 0165). */
export async function explainEntryCreationDenial(ctx: AgentContext, params: { entryType: string; isAlreadyPaid: boolean }): Promise<string | null> {
  const resolved = await loadPermissions(ctx);
  if (!resolved) return astroDenialFor("create");
  if (!isEntryTypeAllowed(resolved.entryRules, params.entryType)) {
    return params.entryType === "RECEIVABLE" ? "Você não pode lançar receitas no Financeiro." : "Você não pode lançar despesas no Financeiro.";
  }
  if (params.isAlreadyPaid && !resolved.entryRules.canSettle) {
    return "Você pode lançar, mas não marcar como pago. Lance em aberto e quem tem acesso dá a baixa.";
  }
  return null;
}
