import { notFound } from "next/navigation";
import prisma from "@/lib/prisma";
import { getPresignedReadUrl } from "@/lib/r2-url";
import { PublicContractView } from "@/features/forge/components/public/public-contract";
import {
  buildContractRenderContext,
  CLIENT_FIELD_LABELS,
  findContractBySignerToken,
  findMissingClientFields,
  isClientSigner,
  readStoredSigners,
  renderContractContent,
  SIGNATURE_CONSENT_TEXT,
} from "@/features/forge/server/contract-signing";

interface Props {
  params: Promise<{ token: string }>;
}

export default async function PublicContractPage({ params }: Props) {
  const { token } = await params;

  const contract = await findContractBySignerToken(token);
  if (!contract) return notFound();

  const storedSigners = readStoredSigners(contract.signers);
  const currentSigner = storedSigners.find((signer) => signer.token === token);
  if (!currentSigner) return notFound();

  const settings = await prisma.forgeSettings.findUnique({
    where: { organizationId: contract.organizationId },
    select: { logoUrl: true, letterheadHeader: true, letterheadFooter: true, proposalBgColor: true },
  });

  const ctx = await buildContractRenderContext(contract);
  const renderedContent = renderContractContent(contract.content, ctx);
  const isCurrentSignerClient = isClientSigner(contract, currentSigner, storedSigners.length);
  const missingClientData = contract.lead ? findMissingClientFields(contract.content, ctx) : [];
  const missingClientFields =
    isCurrentSignerClient && !currentSigner.signed_at
      ? missingClientData.map((field) => ({ field, label: CLIENT_FIELD_LABELS[field] }))
      : [];
  const mustWaitForClient = !isCurrentSignerClient && missingClientData.length > 0;

  // Só o token de quem abriu o link vai para o navegador: com o de outro assinante, dava para assinar no lugar dele (spec 0189, RF-10).
  const signers = await Promise.all(
    storedSigners.map(async (signer) => ({
      name: signer.name,
      email: signer.email,
      token: signer.token === token ? signer.token : "",
      signed_at: signer.signed_at,
      sign_method: signer.sign_method,
      contentSha256: signer.content_sha256 ?? null,
      signatureUrl: signer.signature_key ? await getPresignedReadUrl(signer.signature_key).catch(() => null) : null,
    })),
  );

  const serialized = {
    id: contract.id,
    number: contract.number,
    status: contract.status,
    content: renderedContent,
    value: contract.value.toString(),
    startDate: contract.startDate.toISOString(),
    endDate: contract.endDate.toISOString(),
    signers,
    currentSignerToken: token,
    organization: { id: contract.organization.id, name: contract.organization.name, logo: contract.organization.logo },
    proposal: contract.proposal
      ? {
          title: contract.proposal.title,
          client: contract.proposal.client
            ? { name: contract.proposal.client.name, email: contract.proposal.client.email }
            : null,
        }
      : null,
    clientEmail: ctx.client?.email ?? null,
    missingClientFields,
    mustWaitForClient,
    consentText: SIGNATURE_CONSENT_TEXT,
    settings,
  };

  return <PublicContractView contract={serialized} />;
}
