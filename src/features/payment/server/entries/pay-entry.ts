import "server-only";

import prisma from "@/lib/prisma";
import { logActivity } from "@/features/admin/lib/activity-logger";
import { ENTRY_INCLUDE, formatCents, type PaymentActor } from "./entry-include";
import { queueJournalSync } from "@/features/accounting/server/journal/queue-journal-sync";
import { syncEntryBankPix } from "@/features/payment/server/bank-charges/charge-pix";

// Baixa (total ou parcial) de um lançamento. Devolve um resultado
// discriminado em vez de lançar, para que a procedure escolha o erro HTTP e a
// tool do Astro escolha a frase.

export type PayEntryFailureReason = "not_found" | "cancelled" | "settled" | "over_remaining";

export type PayEntryResult =
  | { ok: true; entry: Awaited<ReturnType<typeof updateEntryAsPaid>>; status: "PAID" | "PARTIAL" }
  | { ok: false; reason: PayEntryFailureReason; message: string };

async function updateEntryAsPaid(params: {
  entryId: string;
  paidAmount: number;
  status: "PAID" | "PARTIAL";
  paidAt: Date;
  accountId?: string;
  notes?: string;
}) {
  return prisma.paymentEntry.update({
    where: { id: params.entryId },
    data: {
      paidAmount: params.paidAmount,
      status: params.status,
      paidAt: params.paidAt,
      ...(params.accountId ? { accountId: params.accountId } : {}),
      ...(params.notes !== undefined ? { notes: params.notes } : {}),
    },
    include: ENTRY_INCLUDE,
  });
}

export async function payPaymentEntryRecord(params: {
  organizationId: string;
  actor: PaymentActor;
  entryId: string;
  paidAmountCents: number;
  paidAt?: string | Date;
  accountId?: string;
  /** Como foi pago (ex.: "PIX direto — cliente pagou por fora"); vai para as observações. */
  paymentNote?: string;
  /** Nome da IA externa que deu a baixa; aparece no histórico como "(via X)". */
  via?: string;
}): Promise<PayEntryResult> {
  const { organizationId, actor, entryId } = params;

  const existing = await prisma.paymentEntry.findFirst({
    where: { id: entryId, organizationId },
  });
  if (!existing) {
    return { ok: false, reason: "not_found", message: "Lançamento não encontrado" };
  }
  if (existing.status === "CANCELLED") {
    return { ok: false, reason: "cancelled", message: "Lançamento cancelado não aceita pagamento" };
  }

  const remaining = existing.amount - existing.paidAmount;
  if (remaining <= 0) {
    return { ok: false, reason: "settled", message: "Lançamento já está quitado" };
  }
  if (params.paidAmountCents > remaining) {
    return {
      ok: false,
      reason: "over_remaining",
      message: `Valor acima do saldo devedor (${formatCents(remaining)})`,
    };
  }

  const newPaid = existing.paidAmount + params.paidAmountCents;
  const status = newPaid >= existing.amount ? "PAID" : "PARTIAL";
  const paidAt = params.paidAt ? new Date(params.paidAt) : new Date();

  const paymentNote = params.paymentNote?.trim();
  const noteLine = paymentNote
    ? `Pagamento de ${formatCents(params.paidAmountCents)} em ${paidAt.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}: ${paymentNote}`
    : null;

  const entry = await updateEntryAsPaid({
    entryId,
    paidAmount: newPaid,
    status,
    paidAt,
    accountId: params.accountId,
    notes: noteLine ? [existing.notes, noteLine].filter(Boolean).join("\n") : undefined,
  });

  await logActivity({
    organizationId,
    userId: actor.id,
    userName: actor.name ?? "",
    userEmail: actor.email ?? "",
    userImage: actor.image,
    appSlug: "payment",
    subAppSlug: "payment-entries",
    featureKey: status === "PAID" ? "payment.entry.paid" : "payment.entry.partial",
    action: status === "PAID" ? "payment.entry.paid" : "payment.entry.partial",
    actionLabel: `${
      status === "PAID"
        ? `Quitou "${entry.description}" (${formatCents(params.paidAmountCents)})`
        : `Recebeu parcial em "${entry.description}" (${formatCents(params.paidAmountCents)})`
    }${params.via ? ` (via ${params.via})` : ""}`,
    resource: entry.description,
    resourceId: entry.id,
    metadata: {
      paidAmount: params.paidAmountCents,
      totalPaid: newPaid,
      totalAmount: existing.amount,
      type: existing.type,
      ...(paymentNote ? { paymentNote } : {}),
      ...(params.via ? { via: params.via } : {}),
    },
  });

  await queueJournalSync(organizationId, [entry.id]);
  // Quitada: o PIX do banco sai do ar (RF-7). Parcial: é revisado para o saldo, para o
  // cliente não pagar o valor cheio pelo copia e cola que já recebeu (spec 0130).
  await syncEntryBankPix({ organizationId, entryId: entry.id });

  return { ok: true, entry, status };
}
