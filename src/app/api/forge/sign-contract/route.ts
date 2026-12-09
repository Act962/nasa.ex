import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { getPostHogClient } from "@/lib/posthog-server";
import { broadcastAgentWorkflowEvent } from "@/inngest/utils";
import { applyContractEvent } from "@/features/forge/server/proposal-event-rules";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { contractId, token, name, method } = body as {
      contractId?: string;
      token?: string;
      name?: string;
      method?: "manual" | "govbr";
    };

    if (!contractId || !token) {
      return NextResponse.json({ error: "Missing contractId or token" }, { status: 400 });
    }

    // manual method always requires a name; govbr uses the existing signer name
    if (method !== "govbr" && !name?.trim()) {
      return NextResponse.json({ error: "Missing name" }, { status: 400 });
    }

    // Lead do contrato (ou da proposta, em contrato antigo) para acordar fluxos que esperam a assinatura.
    const contract = await prisma.forgeContract.findUnique({
      where: { id: contractId },
      include: {
        lead: { select: { id: true, trackingId: true } },
        proposal: {
          select: {
            id: true,
            client: { select: { id: true, trackingId: true } },
          },
        },
      },
    });
    if (!contract) return NextResponse.json({ error: "Not found" }, { status: 404 });

    type ContractSigner = {
      name: string;
      email: string;
      whatsapp?: string;
      token: string;
      signed_at: string | null;
      sign_method?: string;
    };

    // Trava o contrato e relê os signatários: duas assinaturas ao mesmo tempo não podem apagar uma à outra, e só
    // a requisição que completa as assinaturas vira o contrato para ATIVO e dispara os avisos (spec 0175, RNF-5).
    const signing = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "forge_contracts" WHERE id = ${contractId} FOR UPDATE`;
      const locked = await tx.forgeContract.findUnique({ where: { id: contractId }, select: { signers: true, status: true } });
      const lockedSigners = (locked?.signers ?? []) as ContractSigner[];
      const signerIndex = lockedSigners.findIndex((lockedSigner) => lockedSigner.token === token);
      if (signerIndex === -1) return { outcome: "signer_not_found" as const };
      if (lockedSigners[signerIndex].signed_at) return { outcome: "already_signed" as const };

      lockedSigners[signerIndex].signed_at = new Date().toISOString();
      lockedSigners[signerIndex].sign_method = method ?? "manual";
      // For manual: update the name; for govbr: keep the existing name
      if (name?.trim()) lockedSigners[signerIndex].name = name.trim();

      // Este signatário ainda não tinha assinado e o contrato está travado: se agora todos assinaram, foi esta
      // requisição que completou, mesmo que alguém já tenha marcado o contrato como ATIVO antes.
      const hasAllSigned = lockedSigners.every((lockedSigner) => !!lockedSigner.signed_at);
      await tx.forgeContract.update({
        where: { id: contractId },
        data: { signers: lockedSigners, ...(hasAllSigned && locked?.status !== "ATIVO" ? { status: "ATIVO" as const } : {}) },
      });
      return { outcome: "signed" as const, signers: lockedSigners, signerIndex, allSigned: hasAllSigned };
    });
    if (signing.outcome === "signer_not_found") return NextResponse.json({ error: "Signer not found" }, { status: 404 });
    if (signing.outcome === "already_signed") return NextResponse.json({ error: "Already signed" }, { status: 409 });
    const { signers, signerIndex, allSigned } = signing;

    const signer = signers[signerIndex];
    const posthog = getPostHogClient();
    posthog.capture({
      distinctId: signer.email,
      event: "contract_signed",
      properties: {
        contract_id: contractId,
        sign_method: method ?? "manual",
        all_signed: allSigned,
      },
    });
    await posthog.shutdown();

    // Emite `contract-signed` pro engine de workflows acordar runs aguardando
    // esse evento via WAIT_FOR_EVENT. Só dispara quando TODOS assinaram (do
    // contrário workflow disparava antes da hora) e o contrato tem lead. Best-effort.
    const contractLead = contract.lead ?? contract.proposal?.client ?? null;
    if (allSigned && contractLead) {
      await broadcastAgentWorkflowEvent({
        event: "contract-signed",
        leadId: contractLead.id,
        trackingId: contractLead.trackingId,
        organizationId: contract.organizationId,
        extra: {
          contractId,
          proposalId: contract.proposal?.id ?? null,
          signerName: signer.name,
          signMethod: method ?? "manual",
        },
      });
    }
    if (allSigned) {
      await applyContractEvent({ contractId, event: "SIGNED" });
    }

    return NextResponse.json({ ok: true, allSigned });
  } catch (err) {
    console.error("[sign-contract]", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
