import "server-only";
import prisma from "@/lib/prisma";
import type { WebhookSubjectLoader } from "../../ports";
import { leadSnapshotSelect, toLeadSnapshot } from "./lead";
import { proposalSummarySelect, toProposalLink } from "./proposal";

// `data.contract` (assinantes sem o token de assinatura) + resumo da proposta de origem + `data.lead`.

interface StoredSigner {
  name?: string;
  email?: string;
  whatsapp?: string | null;
  signed_at?: string | null;
  sign_method?: string;
}

/** O token do assinante é o link de assinatura: nunca sai do sistema. */
function toPublicSigners(signers: unknown) {
  if (!Array.isArray(signers)) return [];
  return (signers as StoredSigner[]).map((signer) => ({
    name: signer.name ?? null,
    email: signer.email ?? null,
    whatsapp: signer.whatsapp ?? null,
    signedAt: signer.signed_at ?? null,
    signMethod: signer.sign_method ?? null,
  }));
}

export class ContractSubjectLoader implements WebhookSubjectLoader {
  readonly subject = "contract" as const;

  async resolveScope(contractId: string) {
    const contract = await prisma.forgeContract.findUnique({
      where: { id: contractId },
      select: {
        organizationId: true,
        isTemplate: true,
        lead: { select: { trackingId: true } },
        proposal: { select: { client: { select: { trackingId: true } } } },
      },
    });
    if (!contract || contract.isTemplate) return null;
    return { organizationId: contract.organizationId, trackingId: contract.lead?.trackingId ?? contract.proposal?.client?.trackingId ?? null };
  }

  async load(contractId: string) {
    const contract = await prisma.forgeContract.findUnique({
      where: { id: contractId },
      select: {
        id: true,
        number: true,
        status: true,
        startDate: true,
        endDate: true,
        value: true,
        signers: true,
        clientData: true,
        createdAt: true,
        updatedAt: true,
        organization: { select: { id: true, name: true } },
        template: { select: { id: true, name: true } },
        lead: { select: leadSnapshotSelect },
        proposal: { select: { ...proposalSummarySelect, client: { select: leadSnapshotSelect } } },
      },
    });
    if (!contract) return null;
    const signers = toPublicSigners(contract.signers);
    // Contrato sem proposta (fluxo "Enviar contrato", criado à mão) tem o lead direto.
    const client = contract.lead ?? contract.proposal?.client ?? null;
    return {
      organization: contract.organization,
      trackingId: client?.tracking.id ?? null,
      data: {
        contract: {
          id: contract.id,
          number: contract.number,
          status: contract.status,
          value: Number(contract.value),
          currency: "BRL",
          startDate: contract.startDate.toISOString(),
          endDate: contract.endDate.toISOString(),
          template: contract.template,
          clientData: contract.clientData,
          signers,
          isFullySigned: signers.length > 0 && signers.every((signer) => Boolean(signer.signedAt)),
          createdAt: contract.createdAt.toISOString(),
          updatedAt: contract.updatedAt.toISOString(),
        },
        proposal: contract.proposal
          ? {
              id: contract.proposal.id,
              number: contract.proposal.number,
              title: contract.proposal.title,
              status: contract.proposal.status,
              publicUrl: toProposalLink(contract.proposal.publicToken),
            }
          : null,
        lead: client ? toLeadSnapshot(client) : null,
      },
    };
  }
}
