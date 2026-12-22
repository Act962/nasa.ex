import { NextRequest, NextResponse } from "next/server";
import { PutObjectCommand } from "@aws-sdk/client-s3";
import type { Prisma } from "@/generated/prisma/client";
import prisma from "@/lib/prisma";
import { S3 } from "@/lib/s3-client";
import { resolvePublicOrigin } from "@/lib/public-origin";
import { getPostHogClient } from "@/lib/posthog-server";
import { broadcastAgentWorkflowEvent } from "@/inngest/utils";
import { applyContractEvent } from "@/features/forge/server/proposal-event-rules";
import {
  buildContractRenderContext,
  type ClientFieldKey,
  type ContractClientData,
  findContractBySignerToken,
  findMissingClientFields,
  hashContractContent,
  isClientSigner,
  readStoredSigners,
  renderContractContent,
  SIGNATURE_CONSENT_VERSION,
  type StoredContractSigner,
} from "@/features/forge/server/contract-signing";
import { sendSignedCopyEmail, sendSignedWhatsAppNotice } from "@/features/forge/server/contract-signed-effects";

const PNG_DATA_URL_PREFIX = "data:image/png;base64,";
const MAX_SIGNATURE_BYTES = 300 * 1024;
const MIN_SIGNATURE_BYTES = 400;
const CLIENT_FIELD_MAX_LENGTH: Record<ClientFieldKey, number> = {
  name: 160,
  document: 30,
  rg: 30,
  email: 160,
  phone: 30,
  address: 300,
};

type SignRequestBody = {
  contractId?: string;
  token?: string;
  name?: string;
  signatureDataUrl?: string;
  clientFields?: Record<string, unknown>;
  consentAccepted?: boolean;
};

const badRequest = (message: string) => NextResponse.json({ error: message }, { status: 400 });

function readClientIp(req: NextRequest): string | null {
  const forwardedFor = req.headers.get("x-forwarded-for");
  return forwardedFor?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || null;
}

// Assinatura desenhada, com provas, dados que faltam e aviso depois de assinar (spec 0189).
export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as SignRequestBody;
    const { contractId, token } = body;
    const signerName = body.name?.trim() ?? "";

    if (!contractId || !token) return badRequest("Link de assinatura inválido.");
    if (body.consentAccepted !== true) return badRequest("Marque a declaração para assinar.");
    if (signerName.length < 3 || signerName.length > 160) return badRequest("Informe o nome completo.");
    if (!body.signatureDataUrl?.startsWith(PNG_DATA_URL_PREFIX)) return badRequest("Desenhe a sua assinatura.");
    const signatureBytes = Buffer.from(body.signatureDataUrl.slice(PNG_DATA_URL_PREFIX.length), "base64");
    if (signatureBytes.length < MIN_SIGNATURE_BYTES || signatureBytes.length > MAX_SIGNATURE_BYTES) {
      return badRequest("Assinatura inválida. Limpe o quadro e assine de novo.");
    }

    const contract = await findContractBySignerToken(token);
    if (!contract || contract.id !== contractId) return NextResponse.json({ error: "Not found" }, { status: 404 });
    if (contract.status === "CANCELADO" || contract.status === "ENCERRADO") {
      return NextResponse.json({ error: "Este documento não aceita mais assinaturas." }, { status: 409 });
    }

    const signersBefore = readStoredSigners(contract.signers);
    const signerBefore = signersBefore.find((signer) => signer.token === token);
    if (!signerBefore) return NextResponse.json({ error: "Signer not found" }, { status: 404 });
    if (signerBefore.signed_at) return NextResponse.json({ error: "Already signed" }, { status: 409 });

    // Só o cliente completa dados; só os campos que o texto usa e estão vazios (RF-5).
    const isClient = isClientSigner(contract, signerBefore, signersBefore.length);
    const ctxBefore = await buildContractRenderContext(contract);
    const missingClientData = contract.lead ? findMissingClientFields(contract.content, ctxBefore) : [];
    // O texto congela na primeira assinatura: sem os dados do cliente, ele sairia com o CPF em branco (spec 0189, D-6).
    if (!isClient && missingClientData.length > 0) {
      return NextResponse.json(
        { error: "Este documento ainda precisa dos dados do cliente. Assine depois que o cliente assinar." },
        { status: 409 },
      );
    }
    const missingFields = isClient ? missingClientData : [];
    const submittedFields = body.clientFields ?? {};
    const filledFields: Partial<Record<ClientFieldKey, string>> = {};
    for (const field of missingFields) {
      const submittedValue = submittedFields[field];
      const value = typeof submittedValue === "string" ? submittedValue.trim() : "";
      if (value.length < 2 || value.length > CLIENT_FIELD_MAX_LENGTH[field]) {
        return badRequest("Preencha os seus dados antes de assinar.");
      }
      filledFields[field] = value;
    }

    const isFirstSignature = !signersBefore.some((signer) => signer.signed_at);
    const mergedClientData: ContractClientData = {
      ...((contract.clientData ?? {}) as ContractClientData),
      ...filledFields,
    };
    // Na primeira assinatura o texto é resolvido e congelado; depois ele já não tem variáveis (RF-8).
    const ctxForSignature = await buildContractRenderContext({
      ...contract,
      clientData: mergedClientData as unknown as typeof contract.clientData,
    });
    const signedContent = renderContractContent(contract.content, ctxForSignature, false);
    const contentSha256 = hashContractContent(signedContent);

    const signatureKey = `forge-signatures/${contract.organizationId}/${contract.id}/${token}-${Date.now()}.png`;
    await S3.send(
      new PutObjectCommand({
        Bucket: process.env.NEXT_PUBLIC_S3_BUCKET_NAME_IMAGES,
        Key: signatureKey,
        Body: signatureBytes,
        ContentType: "image/png",
      }),
    );

    const signedAt = new Date();
    const evidence: Omit<StoredContractSigner, "email" | "token" | "whatsapp"> = {
      signed_at: signedAt.toISOString(),
      sign_method: "drawn",
      name: signerName,
      signature_key: signatureKey,
      ip: readClientIp(req),
      user_agent: req.headers.get("user-agent")?.slice(0, 400) ?? null,
      content_sha256: contentSha256,
      consent_version: SIGNATURE_CONSENT_VERSION,
    };

    // Trava o contrato e relê: duas assinaturas ao mesmo tempo não se apagam, e o texto não pode ter mudado
    // entre a leitura e a gravação (RNF-4).
    const signing = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "forge_contracts" WHERE id = ${contractId} FOR UPDATE`;
      const locked = await tx.forgeContract.findUnique({
        where: { id: contractId },
        select: { signers: true, status: true, content: true, clientData: true },
      });
      if (!locked) return { outcome: "not_found" as const };
      if (locked.content !== contract.content || JSON.stringify(locked.clientData) !== JSON.stringify(contract.clientData)) {
        return { outcome: "changed" as const };
      }
      const lockedSigners = readStoredSigners(locked.signers);
      const signerIndex = lockedSigners.findIndex((lockedSigner) => lockedSigner.token === token);
      if (signerIndex === -1) return { outcome: "signer_not_found" as const };
      if (lockedSigners[signerIndex].signed_at) return { outcome: "already_signed" as const };
      lockedSigners[signerIndex] = { ...lockedSigners[signerIndex], ...evidence };

      const hasAllSigned = lockedSigners.every((lockedSigner) => !!lockedSigner.signed_at);
      await tx.forgeContract.update({
        where: { id: contractId },
        data: {
          signers: lockedSigners as unknown as Prisma.InputJsonValue,
          ...(isFirstSignature ? { content: signedContent } : {}),
          ...(Object.keys(filledFields).length > 0 ? { clientData: mergedClientData as Prisma.InputJsonValue } : {}),
          ...(hasAllSigned && locked.status !== "ATIVO" ? { status: "ATIVO" as const } : {}),
        },
      });

      // CPF e e-mail digitados completam o lead só onde ele estava vazio (RF-6).
      if (isClient && contract.lead && (filledFields.document || filledFields.email)) {
        await tx.lead.update({
          where: { id: contract.lead.id },
          data: {
            ...(filledFields.document && !contract.lead.document ? { document: filledFields.document } : {}),
            ...(filledFields.email && !contract.lead.email ? { email: filledFields.email } : {}),
          },
        });
      }
      return { outcome: "signed" as const, signers: lockedSigners, signerIndex, allSigned: hasAllSigned };
    });

    if (signing.outcome === "not_found") return NextResponse.json({ error: "Not found" }, { status: 404 });
    if (signing.outcome === "signer_not_found") return NextResponse.json({ error: "Signer not found" }, { status: 404 });
    if (signing.outcome === "already_signed") return NextResponse.json({ error: "Already signed" }, { status: 409 });
    if (signing.outcome === "changed") {
      return NextResponse.json({ error: "O documento foi atualizado. Recarregue a página e assine de novo." }, { status: 409 });
    }

    const { signers, signerIndex, allSigned } = signing;
    const signer = signers[signerIndex];

    const posthog = getPostHogClient();
    posthog.capture({
      distinctId: signer.email || signer.token,
      event: "contract_signed",
      properties: { contract_id: contractId, sign_method: "drawn", all_signed: allSigned },
    });
    await posthog.shutdown();

    // Emite `contract-signed` pro engine de workflows acordar runs aguardando esse evento. Só quando TODOS assinaram.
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
          signMethod: "drawn",
        },
      });
    }
    if (allSigned) {
      await applyContractEvent({ contractId, event: "SIGNED" });
    }

    // Cópia por e-mail e aviso no WhatsApp: depois do commit, sem desfazer a assinatura se falharem (RNF-1).
    const copyEmail = signer.email || (isClient ? (filledFields.email ?? ctxForSignature.client?.email ?? null) : null);
    await sendSignedCopyEmail({
      to: copyEmail,
      signerName: signer.name,
      organizationName: contract.organization.name,
      contractNumber: contract.number,
      contractTitle: contract.proposal?.title ?? null,
      signedAt,
      contentSha256,
      documentUrl: `${resolvePublicOrigin(req.headers)}/contrato/${token}`,
    });
    if (isClient && contract.lead) {
      await sendSignedWhatsAppNotice({
        leadId: contract.lead.id,
        trackingId: contract.lead.trackingId,
        contractNumber: contract.number,
        hasEmailCopy: !!copyEmail,
      });
    }

    return NextResponse.json({ ok: true, allSigned });
  } catch (err) {
    console.error("[sign-contract]", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
