import "server-only";

import prisma from "@/lib/prisma";

// Conta e categoria de uma conta a receber gerada pelo sistema (ex.: orçamento aprovado, spec 0162).
// Sem elas o lançamento existe, mas some das telas que separam por conta ou categoria
// (saldo, fluxo de caixa, receitas por categoria).
// Conta: a marcada como padrão; senão a primeira ativa. Categoria: a primeira de receita ativa.
export async function resolveDefaultReceivableTargets(organizationId: string): Promise<{
  accountId: string | undefined;
  categoryId: string | undefined;
}> {
  const [account, category] = await Promise.all([
    prisma.paymentBankAccount.findFirst({
      where: { organizationId, isActive: true },
      orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }],
      select: { id: true },
    }),
    prisma.paymentCategory.findFirst({
      where: { organizationId, isActive: true, type: "REVENUE", parentId: null },
      orderBy: { createdAt: "asc" },
      select: { id: true },
    }),
  ]);
  return { accountId: account?.id, categoryId: category?.id };
}
