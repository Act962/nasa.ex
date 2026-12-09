import "server-only";
import prisma from "@/lib/prisma";
import { resolvePublicOrigin } from "@/lib/public-origin";
import { summarizeProposalTotals } from "@/features/forge/lib/proposal-look";
import type { WebhookSubjectLoader } from "../../ports";
import { leadSnapshotSelect, toLeadSnapshot } from "./lead";

// `data.proposal` (itens, totais, link público, contratos) + `data.lead` do cliente, quando há.

const toNumberOrNull = (value: { toString(): string } | null) => (value === null ? null : Number(value));
const toIsoOrNull = (value: Date | null) => value?.toISOString() ?? null;

export const proposalSummarySelect = {
  id: true,
  number: true,
  title: true,
  status: true,
  publicToken: true,
} as const;

export function toProposalLink(publicToken: string) {
  return `${resolvePublicOrigin()}/proposta/${publicToken}`;
}

export class ProposalSubjectLoader implements WebhookSubjectLoader {
  readonly subject = "proposal" as const;

  async resolveScope(proposalId: string) {
    const proposal = await prisma.forgeProposal.findUnique({
      where: { id: proposalId },
      select: { organizationId: true, isTemplate: true, client: { select: { trackingId: true } } },
    });
    // Modelo de proposta não é negócio de cliente: não sai webhook.
    if (!proposal || proposal.isTemplate) return null;
    return { organizationId: proposal.organizationId, trackingId: proposal.client?.trackingId ?? null };
  }

  async load(proposalId: string) {
    const proposal = await prisma.forgeProposal.findUnique({
      where: { id: proposalId },
      select: {
        ...proposalSummarySelect,
        description: true,
        validUntil: true,
        executionDueDate: true,
        paidAt: true,
        paymentLink: true,
        paymentGateway: true,
        paymentMethod: true,
        installments: true,
        discount: true,
        discountType: true,
        contractMonths: true,
        createdAt: true,
        updatedAt: true,
        organization: { select: { id: true, name: true } },
        responsible: { select: { id: true, name: true, email: true } },
        client: { select: leadSnapshotSelect },
        products: {
          orderBy: { order: "asc" },
          select: {
            quantity: true,
            unitValue: true,
            discount: true,
            description: true,
            dueDate: true,
            product: { select: { id: true, name: true, sku: true, unit: true, kind: true } },
          },
        },
        contracts: { select: { id: true, number: true, status: true }, orderBy: { number: "asc" } },
      },
    });
    if (!proposal) return null;

    const items = proposal.products.map((line) => {
      const quantity = Number(line.quantity);
      const unitValue = Number(line.unitValue);
      const discount = Number(line.discount ?? 0);
      return {
        product: line.product,
        description: line.description,
        quantity,
        unitValue,
        discount,
        total: quantity * unitValue - discount,
        dueDate: toIsoOrNull(line.dueDate),
      };
    });
    const totals = summarizeProposalTotals(items, { value: Number(proposal.discount ?? 0), type: proposal.discountType });

    return {
      organization: proposal.organization,
      trackingId: proposal.client?.tracking.id ?? null,
      data: {
        proposal: {
          id: proposal.id,
          number: proposal.number,
          title: proposal.title,
          status: proposal.status,
          description: proposal.description,
          currency: "BRL",
          items,
          discount: toNumberOrNull(proposal.discount),
          discountType: proposal.discountType,
          totals: { gross: totals.fullTotal, discount: totals.discountTotal, total: totals.total },
          payment: {
            link: proposal.paymentLink,
            gateway: proposal.paymentGateway,
            method: proposal.paymentMethod,
            installments: proposal.installments,
            paidAt: toIsoOrNull(proposal.paidAt),
          },
          validUntil: toIsoOrNull(proposal.validUntil),
          executionDueDate: toIsoOrNull(proposal.executionDueDate),
          contractMonths: proposal.contractMonths,
          responsible: proposal.responsible,
          contracts: proposal.contracts,
          publicUrl: toProposalLink(proposal.publicToken),
          createdAt: proposal.createdAt.toISOString(),
          updatedAt: proposal.updatedAt.toISOString(),
        },
        lead: proposal.client ? toLeadSnapshot(proposal.client) : null,
      },
    };
  }
}
