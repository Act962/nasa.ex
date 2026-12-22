// Monta o texto do contrato para a página pública e para a assinatura (spec 0189): os dois lados precisam do mesmo texto.
import "server-only";

import { createHash } from "node:crypto";
import prisma from "@/lib/prisma";
import { normalizePhone } from "@/utils/format-phone";
import { formatLeadAddress } from "@/features/forge/lib/proposal-closing";
import { findUnresolved, renderTemplate, type RenderContext } from "@/features/forge/utils/render-template";

export type StoredContractSigner = {
  name: string;
  email: string;
  whatsapp?: string | null;
  token: string;
  signed_at: string | null;
  sign_method?: string;
  signature_key?: string;
  ip?: string | null;
  user_agent?: string | null;
  content_sha256?: string;
  consent_version?: string;
};

export type ContractClientData = {
  name?: string | null;
  document?: string | null;
  rg?: string | null;
  email?: string | null;
  phone?: string | null;
  address?: string | null;
  contactName?: string | null;
};

export type ClientFieldKey = "name" | "document" | "rg" | "email" | "phone" | "address";

/** Versão do texto da declaração aceita na assinatura: fica gravada com cada assinante (RF-9). */
export const SIGNATURE_CONSENT_VERSION = "2026-12-22";

export const SIGNATURE_CONSENT_TEXT =
  "Declaro que li o documento acima, que os dados informados são verdadeiros e que aceito a assinatura eletrônica " +
  "como meio válido de comprovar a minha autoria e a integridade deste documento (MP 2.200-2/2001, art. 10, § 2º, " +
  "e Lei 14.063/2020).";

// Variáveis do texto que vêm de dado do cliente e o campo do contrato onde a resposta é guardada.
const CLIENT_VARIABLE_FIELDS: Record<string, ClientFieldKey> = {
  cliente_nome: "name",
  cliente_documento: "document",
  cliente_cpf: "document",
  cliente_cnpj: "document",
  cliente_rg: "rg",
  cliente_email: "email",
  cliente_telefone: "phone",
  cliente_endereco: "address",
  "cliente_endereço": "address",
};

export const CLIENT_FIELD_LABELS: Record<ClientFieldKey, string> = {
  name: "Nome completo",
  document: "CPF",
  rg: "RG",
  email: "E-mail",
  phone: "Telefone com DDD",
  address: "Endereço completo",
};

const contractForSigningInclude = {
  organization: {
    select: {
      id: true,
      name: true,
      logo: true,
      cnpj: true,
      contactEmail: true,
      contactPhone: true,
      addressLine: true,
      city: true,
      state: true,
      postalCode: true,
    },
  },
  proposal: {
    include: {
      client: { select: { id: true, name: true, email: true, phone: true, document: true, trackingId: true } },
    },
  },
  lead: {
    select: {
      id: true,
      name: true,
      email: true,
      phone: true,
      document: true,
      trackingId: true,
      addressStreet: true,
      addressNumber: true,
      addressComplement: true,
      addressNeighborhood: true,
      addressCity: true,
      addressState: true,
      addressZipCode: true,
    },
  },
} as const;

/** Acha o contrato pelo token de um assinante, sem varrer os contratos de todas as empresas. */
export async function findContractBySignerToken(token: string) {
  if (!token) return null;
  return prisma.forgeContract.findFirst({
    where: { signers: { array_contains: [{ token }] } },
    include: contractForSigningInclude,
  });
}

export type ContractForSigning = NonNullable<Awaited<ReturnType<typeof findContractBySignerToken>>>;

export function readStoredSigners(signers: unknown): StoredContractSigner[] {
  return Array.isArray(signers) ? (signers as StoredContractSigner[]) : [];
}

const pickText = (...values: (string | null | undefined)[]): string | null =>
  values.find((value) => typeof value === "string" && value.trim() !== "")?.trim() ?? null;

export async function buildContractRenderContext(contract: ContractForSigning): Promise<RenderContext> {
  const proposalItems = contract.proposalId
    ? await prisma.forgeProposalProduct.findMany({
        where: { proposalId: contract.proposalId },
        select: { quantity: true, unitValue: true, discount: true, product: { select: { name: true } } },
        orderBy: { order: "asc" },
      })
    : [];

  const clientData = (contract.clientData ?? null) as ContractClientData | null;
  const lead = contract.lead;
  const proposalClient = contract.proposal?.client ?? null;
  const client = {
    name: pickText(clientData?.name, lead?.name, proposalClient?.name),
    email: pickText(clientData?.email, lead?.email, proposalClient?.email),
    document: pickText(clientData?.document, lead?.document, proposalClient?.document),
    rg: pickText(clientData?.rg),
    phone: pickText(clientData?.phone, lead?.phone, proposalClient?.phone),
    address: pickText(clientData?.address, lead ? formatLeadAddress(lead) : null),
    contactName: pickText(clientData?.contactName),
  };
  const hasClient = Object.values(client).some(Boolean);

  return {
    organization: {
      name: contract.organization.name,
      cnpj: contract.organization.cnpj ?? null,
      contactEmail: contract.organization.contactEmail ?? null,
      contactPhone: contract.organization.contactPhone ?? null,
      addressLine: contract.organization.addressLine ?? null,
      city: contract.organization.city ?? null,
      state: contract.organization.state ?? null,
      postalCode: contract.organization.postalCode ?? null,
    },
    client: hasClient ? client : null,
    contract: {
      number: contract.number,
      value: contract.value.toString(),
      startDate: contract.startDate,
      endDate: contract.endDate,
    },
    proposal: contract.proposal
      ? {
          number: contract.proposal.number,
          title: contract.proposal.title,
          validUntil: contract.proposal.validUntil,
          items: proposalItems.map((item) => ({
            name: item.product.name,
            quantity: item.quantity.toString(),
            unitValue: item.unitValue.toString(),
            discount: item.discount?.toString() ?? null,
          })),
        }
      : null,
    now: contract.createdAt,
  };
}

/** Campos do cliente que o texto usa e que estão vazios: só esses são pedidos a quem assina (RF-5). */
export function findMissingClientFields(content: string | null, ctx: RenderContext): ClientFieldKey[] {
  const missing = new Set<ClientFieldKey>();
  for (const unresolved of findUnresolved(content, ctx)) {
    const field = CLIENT_VARIABLE_FIELDS[unresolved.key];
    if (field) missing.add(field);
  }
  return [...missing];
}

/** O cliente é quem tem o WhatsApp ou o e-mail do lead; com lead e um único assinante, é ele (spec 0189, D-4). */
export function isClientSigner(contract: ContractForSigning, signer: StoredContractSigner, signersCount: number): boolean {
  const lead = contract.lead ?? null;
  if (!lead) return false;
  const leadPhone = normalizePhone(lead.phone ?? "");
  const signerPhone = normalizePhone(signer.whatsapp ?? "");
  if (leadPhone && signerPhone && (leadPhone.endsWith(signerPhone.slice(-8)) || signerPhone.endsWith(leadPhone.slice(-8)))) {
    return true;
  }
  const leadEmail = lead.email?.trim().toLowerCase();
  if (leadEmail && signer.email?.trim().toLowerCase() === leadEmail) return true;
  return signersCount === 1;
}

export function renderContractContent(content: string | null, ctx: RenderContext, highlightMissing = true): string {
  return renderTemplate(content ?? "", ctx, { highlightMissing });
}

export function hashContractContent(renderedContent: string): string {
  return createHash("sha256").update(renderedContent, "utf8").digest("hex");
}
