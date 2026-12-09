import "server-only";
import prisma from "@/lib/prisma";
import { resolvePublicOrigin } from "@/lib/public-origin";
import type { WebhookSubjectLoader } from "../../ports";

// Foto do lead: vai em `data.lead` de todo evento que tem um lead ligado (agendamento, proposta, formulário).

export const leadSnapshotSelect = {
  id: true,
  name: true,
  email: true,
  phone: true,
  document: true,
  source: true,
  temperature: true,
  amount: true,
  currentAction: true,
  createdAt: true,
  utmSource: true,
  utmMedium: true,
  utmCampaign: true,
  utmContent: true,
  utmTerm: true,
  tracking: { select: { id: true, name: true } },
  status: { select: { id: true, name: true } },
  responsible: { select: { id: true, name: true, email: true } },
  leadTags: { select: { tag: { select: { id: true, name: true } } } },
} as const;

type LeadSnapshotRow = NonNullable<Awaited<ReturnType<typeof loadLeadRow>>>;

function loadLeadRow(leadId: string) {
  return prisma.lead.findUnique({
    where: { id: leadId },
    select: { ...leadSnapshotSelect, tracking: { select: { id: true, name: true, organization: { select: { id: true, name: true } } } } },
  });
}

export function toLeadSnapshot(lead: Omit<LeadSnapshotRow, "tracking"> & { tracking: { id: string; name: string } }) {
  const utm = {
    source: lead.utmSource,
    medium: lead.utmMedium,
    campaign: lead.utmCampaign,
    content: lead.utmContent,
    term: lead.utmTerm,
  };
  return {
    id: lead.id,
    name: lead.name,
    email: lead.email,
    phone: lead.phone,
    document: lead.document,
    source: lead.source,
    temperature: lead.temperature,
    amount: Number(lead.amount),
    situation: lead.currentAction,
    createdAt: lead.createdAt.toISOString(),
    tracking: { id: lead.tracking.id, name: lead.tracking.name },
    status: lead.status,
    responsible: lead.responsible,
    tags: lead.leadTags.map((leadTag) => leadTag.tag),
    utm: Object.values(utm).some(Boolean) ? utm : null,
    url: `${resolvePublicOrigin()}/contatos/${lead.id}`,
  };
}

export class LeadSubjectLoader implements WebhookSubjectLoader {
  readonly subject = "lead" as const;

  async resolveScope(leadId: string) {
    const lead = await prisma.lead.findUnique({ where: { id: leadId }, select: { trackingId: true, tracking: { select: { organizationId: true } } } });
    return lead ? { organizationId: lead.tracking.organizationId, trackingId: lead.trackingId } : null;
  }

  async load(leadId: string) {
    const lead = await loadLeadRow(leadId);
    if (!lead) return null;
    return { organization: lead.tracking.organization, trackingId: lead.tracking.id, data: { lead: toLeadSnapshot(lead) } };
  }
}
