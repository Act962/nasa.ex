import "server-only";

import type { Prisma } from "@/generated/prisma/client";
import type { PaymentEntryRules } from "@/features/payment/lib/permissions";

// Filtro único de escopo e tipo dos lançamentos (spec 0165, D-3). Toda rota, ferramenta do Astro ou do MCP que
// lista, soma ou abre lançamento por id junta este pedaço ao `where`. Sem restrição, devolve `{}` (como sempre foi).
export function paymentEntryScopeWhere(rules: PaymentEntryRules, userId: string): Prisma.PaymentEntryWhereInput {
  const where: Prisma.PaymentEntryWhereInput = {};
  if (rules.entryScope === "OWN") where.createdById = userId;
  const { receivable, payable } = rules.entryTypes;
  if (receivable && !payable) where.type = "RECEIVABLE";
  else if (payable && !receivable) where.type = "PAYABLE";
  else if (!receivable && !payable) where.id = { in: [] };
  return where;
}

/**
 * Anexos que o usuário enxerga: os dos lançamentos do escopo e os soltos que ele mesmo enviou (o form sobe o arquivo
 * antes de salvar o lançamento). Sem restrição, nada muda.
 */
export function scopedAttachmentWhere(rules: PaymentEntryRules, userId: string): Prisma.PaymentAttachmentWhereInput {
  const scopeWhere = paymentEntryScopeWhere(rules, userId);
  if (Object.keys(scopeWhere).length === 0) return {};
  return { OR: [{ entry: scopeWhere }, { entryId: null, uploadedById: userId }] };
}
