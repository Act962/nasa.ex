import "server-only";

import type { ForgeContractStatus, ForgeProposalStatus } from "@/generated/prisma/enums";
import prisma from "@/lib/prisma";

// Histórico comercial do lead no Comercial (Forge): o que ele comprou (proposta paga, aprovada
// ou com contrato ativo) e o resumo das propostas aprovadas, em aberto e não aprovadas.
// Usado pela aba Produtos/Serviços do lead e pelo atendimento com IA (ofertas personalizadas).

const PROPOSAL_HISTORY_LIMIT = 100;

type DecimalLike = { toNumber: () => number };

type ProposalTotalInput = {
  discount: DecimalLike | null;
  discountType: string | null;
  products: { quantity: DecimalLike; unitValue: DecimalLike; discount: DecimalLike | null }[];
};

export function toForgeItemTotal(item: ProposalTotalInput["products"][number]): number {
  return item.quantity.toNumber() * item.unitValue.toNumber() - (item.discount?.toNumber() ?? 0);
}

export function toForgeProposalTotal(proposal: ProposalTotalInput): number {
  let subtotal = proposal.products.reduce((sum, item) => sum + toForgeItemTotal(item), 0);
  if (proposal.discount) {
    const proposalDiscount = proposal.discount.toNumber();
    subtotal = proposal.discountType === "PERCENTUAL" ? subtotal * (1 - proposalDiscount / 100) : subtotal - proposalDiscount;
  }
  return Math.max(0, subtotal);
}

export type ProposalOutcome = "APPROVED" | "OPEN" | "LOST";

const OUTCOME_BY_STATUS: Record<ForgeProposalStatus, ProposalOutcome> = {
  RASCUNHO: "OPEN",
  ENVIADA: "OPEN",
  VISUALIZADA: "OPEN",
  APROVADA: "APPROVED",
  PAGA: "APPROVED",
  EXPIRADA: "LOST",
  CANCELADA: "LOST",
};

export interface LeadForgePurchase {
  proposalId: string;
  number: number;
  title: string;
  status: ForgeProposalStatus;
  contractStatus: ForgeContractStatus | null;
  purchasedAt: string;
  total: number;
  items: { name: string; quantity: number; unitValue: number; discount: number; total: number; imageUrl: string | null }[];
}

export interface LeadProposalSummaryLine {
  proposalId: string;
  number: number;
  title: string;
  status: ForgeProposalStatus;
  outcome: ProposalOutcome;
  total: number;
  createdAt: string;
}

export interface LeadForgeHistory {
  purchases: LeadForgePurchase[];
  proposals: LeadProposalSummaryLine[];
  proposalTotals: Record<ProposalOutcome, { count: number; value: number }>;
}

export async function loadLeadForgeHistory(organizationId: string, leadId: string): Promise<LeadForgeHistory> {
  const rows = await prisma.forgeProposal.findMany({
    where: { clientId: leadId, organizationId, isTemplate: false },
    orderBy: { createdAt: "desc" },
    take: PROPOSAL_HISTORY_LIMIT,
    select: {
      id: true,
      number: true,
      title: true,
      status: true,
      createdAt: true,
      updatedAt: true,
      paidAt: true,
      discount: true,
      discountType: true,
      contracts: { orderBy: { startDate: "desc" }, take: 1, select: { status: true, startDate: true } },
      products: {
        orderBy: { order: "asc" },
        select: {
          quantity: true,
          unitValue: true,
          discount: true,
          product: { select: { name: true, imageUrl: true } },
        },
      },
    },
  });

  const proposalTotals: LeadForgeHistory["proposalTotals"] = {
    APPROVED: { count: 0, value: 0 },
    OPEN: { count: 0, value: 0 },
    LOST: { count: 0, value: 0 },
  };
  const proposals: LeadProposalSummaryLine[] = [];
  const purchases: LeadForgePurchase[] = [];

  for (const row of rows) {
    const total = toForgeProposalTotal(row);
    const outcome = OUTCOME_BY_STATUS[row.status];
    proposalTotals[outcome].count += 1;
    proposalTotals[outcome].value += total;
    proposals.push({
      proposalId: row.id,
      number: row.number,
      title: row.title,
      status: row.status,
      outcome,
      total,
      createdAt: row.createdAt.toISOString(),
    });

    const latestContract = row.contracts[0] ?? null;
    const hasActiveContract = latestContract?.status === "ATIVO";
    if (outcome !== "APPROVED" && !hasActiveContract) continue;
    const purchasedAt = hasActiveContract && latestContract ? latestContract.startDate : (row.paidAt ?? row.updatedAt);
    purchases.push({
      proposalId: row.id,
      number: row.number,
      title: row.title,
      status: row.status,
      contractStatus: latestContract?.status ?? null,
      purchasedAt: purchasedAt.toISOString(),
      total,
      items: row.products.map((item) => ({
        name: item.product.name,
        quantity: item.quantity.toNumber(),
        unitValue: item.unitValue.toNumber(),
        discount: item.discount?.toNumber() ?? 0,
        total: toForgeItemTotal(item),
        imageUrl: item.product.imageUrl,
      })),
    });
  }

  purchases.sort((first, second) => second.purchasedAt.localeCompare(first.purchasedAt));
  return { purchases, proposals, proposalTotals };
}
