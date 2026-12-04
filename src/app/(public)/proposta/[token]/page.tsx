import prisma from "@/lib/prisma";
import { notFound } from "next/navigation";
import { PublicProposalView } from "@/features/forge/components/public/public-proposal";
import { ProposalViewTracker } from "@/features/forge/components/public/proposal-view-tracker";
import { renderTemplate, type RenderContext } from "@/features/forge/utils/render-template";
import { CLIENT_PROPOSAL_LINES_SELECT, toClientProposalLines } from "@/features/forge/server/client-proposal-lines";

interface Props {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ preview?: string; print?: string }>;
}

export default async function PublicProposalPage({ params, searchParams }: Props) {
  const { token } = await params;
  // ?preview=1: miniatura da lista do Forge — não conta como visualização do cliente.
  const { preview, print } = await searchParams;
  const isPreview = preview === "1";
  // ?print=1: "Baixar proposta" do orçamento (spec 0161, RF-15) já abre a impressão em PDF.
  const shouldAutoPrint = print === "1" && !isPreview;

  const proposal = await prisma.forgeProposal.findUnique({
    where: { publicToken: token },
    include: {
      organization: {
        select: {
          id: true,
          name: true,
          slug: true,
          logo: true,
          cnpj: true,
          contactEmail: true,
          contactPhone: true,
          addressLine: true,
          city: true,
          state: true,
          postalCode: true,
          website: true,
          bio: true,
        },
      },
      client: {
        select: {
          id: true,
          name: true,
          email: true,
          phone: true,
          document: true,
          profile: true,
        },
      },
      // Include the responsible person for the PDF footer + avatar
      responsible: { select: { id: true, name: true, image: true } },
      // Seleção explícita: o custo do item nunca chega ao navegador do cliente (spec 0161, RF-10).
      products: CLIENT_PROPOSAL_LINES_SELECT,
    },
  });

  if (!proposal) return notFound();

  const settings = await prisma.forgeSettings.findUnique({
    where: { organizationId: proposal.organizationId },
  });

  const ctx: RenderContext = {
    organization: {
      name: proposal.organization.name,
      cnpj: proposal.organization.cnpj ?? null,
      contactEmail: proposal.organization.contactEmail ?? null,
      contactPhone: proposal.organization.contactPhone ?? null,
      addressLine: proposal.organization.addressLine ?? null,
      city: proposal.organization.city ?? null,
      state: proposal.organization.state ?? null,
      postalCode: proposal.organization.postalCode ?? null,
    },
    client: proposal.client
      ? {
          name: proposal.client.name,
          email: proposal.client.email,
          document: proposal.client.document,
          phone: proposal.client.phone,
          address: null,
          contactName: null,
        }
      : null,
    contract: null,
    proposal: {
      number: proposal.number,
      title: proposal.title,
      validUntil: proposal.validUntil,
      items: proposal.products.map((item) => ({
        name: item.product.name,
        quantity: item.quantity.toString(),
        unitValue: item.unitValue.toString(),
        discount: item.discount?.toString() ?? null,
      })),
    },
  };

  const renderedDescription = renderTemplate(proposal.description ?? "", ctx);

  const serialized = {
    ...proposal,
    description: renderedDescription,
    discount: proposal.discount?.toString() ?? null,
    validUntil: proposal.validUntil?.toISOString() ?? null,
    executionDueDate: proposal.executionDueDate?.toISOString() ?? null,
    createdAt: proposal.createdAt.toISOString(),
    updatedAt: proposal.updatedAt.toISOString(),
    // Responsible person name (for PDF footer)
    responsibleName: proposal.responsible?.name ?? null,
    // headerConfig is Prisma JsonValue; cast to the expected record shape
    headerConfig: (proposal.headerConfig ?? null) as Record<string, unknown> | null,
    products: toClientProposalLines({
      title: proposal.title,
      showItemPricesToClient: proposal.showItemPricesToClient,
      products: proposal.products,
    }),
    settings: settings
      ? {
          ...settings,
          commissionPercentage: settings.commissionPercentage.toString(),
          createdAt: settings.createdAt.toISOString(),
          updatedAt: settings.updatedAt.toISOString(),
        }
      : null,
  };

  return (
    <>
      {!isPreview && (
        <ProposalViewTracker
          token={token}
          responsibleId={proposal.responsibleId}
          createdById={proposal.createdById}
        />
      )}
      <PublicProposalView
        proposal={serialized}
        token={token}
        shouldAutoPrint={shouldAutoPrint}
      />
    </>
  );
}
