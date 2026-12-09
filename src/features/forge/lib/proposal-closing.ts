import "server-only";
import prisma from "@/lib/prisma";

// Fechamento da proposta pelo link público (spec 0159): contrato pelo modelo. Tag e avisos: spec 0175.

export const DEFAULT_CONTRACT_MONTHS = 12;

/** Texto do contrato no aceite: modelo da proposta, senão o padrão da empresa. `null` = sem modelo (usa a descrição). */
export async function resolveAcceptContractTemplate(params: {
  organizationId: string;
  proposalTemplateId: string | null;
}): Promise<{ id: string; content: string } | null> {
  const settings = params.proposalTemplateId
    ? null
    : await prisma.forgeSettings.findUnique({
        where: { organizationId: params.organizationId },
        select: { defaultContractTemplateId: true },
      });
  const templateId = params.proposalTemplateId ?? settings?.defaultContractTemplateId;
  if (!templateId) return null;
  return prisma.forgeContractTemplate.findFirst({
    where: { id: templateId, organizationId: params.organizationId },
    select: { id: true, content: true },
  });
}

/** Soma meses sem estourar o fim do mês: 31/01 + 1 mês = 28/02, não 03/03. */
export function addMonths(start: Date, months: number): Date {
  const end = new Date(start);
  end.setDate(1);
  end.setMonth(end.getMonth() + months);
  const lastDayOfMonth = new Date(end.getFullYear(), end.getMonth() + 1, 0).getDate();
  end.setDate(Math.min(start.getDate(), lastDayOfMonth));
  return end;
}

/** Endereço do lead numa linha, para `{{cliente_endereco}}` do contrato. */
export function formatLeadAddress(lead: {
  addressStreet: string | null;
  addressNumber: string | null;
  addressComplement: string | null;
  addressNeighborhood: string | null;
  addressCity: string | null;
  addressState: string | null;
  addressZipCode: string | null;
}): string | null {
  const street = [lead.addressStreet, lead.addressNumber].filter(Boolean).join(", ");
  const cityState = [lead.addressCity, lead.addressState].filter(Boolean).join("/");
  const parts = [street, lead.addressComplement, lead.addressNeighborhood, cityState, lead.addressZipCode].filter(Boolean);
  return parts.length ? parts.join(" - ") : null;
}
