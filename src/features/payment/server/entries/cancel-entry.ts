import "server-only";

import prisma from "@/lib/prisma";
import { queueJournalSync } from "@/features/accounting/server/journal/queue-journal-sync";
import { cancelEntryBankPix } from "@/features/payment/server/bank-charges/charge-pix";
import type { Prisma } from "@/generated/prisma/client";

// Cancelamento (soft) de lançamento, usado pela tela e pelo MCP. O chamador já conferiu permissão e escopo.

export type CancelEntryResult =
  | { ok: true; entry: { id: string; description: string; amount: number } }
  | { ok: false; reason: "not_found" | "already_cancelled"; message: string };

export async function cancelPaymentEntryRecord(params: {
  organizationId: string;
  entryId: string;
  scopeWhere?: Prisma.PaymentEntryWhereInput;
}): Promise<CancelEntryResult> {
  const existing = await prisma.paymentEntry.findFirst({
    where: { id: params.entryId, organizationId: params.organizationId, ...params.scopeWhere },
    select: { id: true, status: true, description: true, amount: true },
  });
  if (!existing) return { ok: false, reason: "not_found", message: "Lançamento não encontrado" };
  if (existing.status === "CANCELLED") return { ok: false, reason: "already_cancelled", message: "Lançamento já está cancelado" };

  await prisma.paymentEntry.update({ where: { id: existing.id }, data: { status: "CANCELLED" } });
  await queueJournalSync(params.organizationId, [existing.id]);
  await cancelEntryBankPix({ organizationId: params.organizationId, entryId: existing.id });
  return { ok: true, entry: { id: existing.id, description: existing.description, amount: existing.amount } };
}
