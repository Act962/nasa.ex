import "server-only";
import prisma from "@/lib/prisma";
import { normalizeWhatsappPhoneBr } from "@/utils/format-phone";
import type { ActiveEntryOfFlow, EntryContact } from "../lib/entry-rules";

// Quem está escrevendo, para o público dos fluxos (spec 0154, RF-2 e RNF-2): as etiquetas do lead e os membros
// escolhidos nos fluxos cujo telefone é o do lead. Só busca o que algum fluxo ativo do número usa.

function phoneKey(raw: string | null | undefined): string | null {
  return normalizeWhatsappPhoneBr(raw) ?? (raw ? raw.replace(/\D/g, "") || null : null);
}

/** Membros da empresa e o telefone de cada um: o do cadastro e os números ligados ao ASTRO. */
export async function loadMemberPhones(params: { organizationId: string; userIds?: string[] }): Promise<Map<string, string[]>> {
  const members = await prisma.member.findMany({
    where: { organizationId: params.organizationId, ...(params.userIds ? { userId: { in: params.userIds } } : {}) },
    select: {
      userId: true,
      user: {
        select: {
          phone: true,
          whatsappBindings: { where: { organizationId: params.organizationId, isActive: true }, select: { phoneE164: true } },
        },
      },
    },
  });
  const phonesByUser = new Map<string, string[]>();
  for (const member of members) {
    const phones = [member.user.phone, ...member.user.whatsappBindings.map((binding) => binding.phoneE164)]
      .map(phoneKey)
      .filter((phone): phone is string => Boolean(phone));
    phonesByUser.set(member.userId, [...new Set(phones)]);
  }
  return phonesByUser;
}

export async function loadEntryContact(params: { leadId: string; trackingId: string; flows: ActiveEntryOfFlow[] }): Promise<EntryContact> {
  const usesTags = params.flows.some((flow) => flow.entry.audience.kind === "TAGS");
  const memberUserIds = [...new Set(params.flows.flatMap((flow) => (flow.entry.audience.kind === "MEMBERS" ? flow.entry.audience.userIds : [])))];
  if (!usesTags && memberUserIds.length === 0) return { tagIds: [], memberUserIds: [] };

  const lead = await prisma.lead.findUnique({
    where: { id: params.leadId },
    select: {
      phone: true,
      tracking: { select: { organizationId: true } },
      leadTags: { where: { tag: { archivedAt: null } }, select: { tagId: true } },
    },
  });
  if (!lead) return { tagIds: [], memberUserIds: [] };
  const tagIds = lead.leadTags.map((leadTag) => leadTag.tagId);

  const leadPhone = phoneKey(lead.phone);
  if (memberUserIds.length === 0 || !leadPhone) return { tagIds, memberUserIds: [] };
  const phonesByUser = await loadMemberPhones({ organizationId: lead.tracking.organizationId, userIds: memberUserIds });
  const matchedUserIds = [...phonesByUser.entries()].filter(([, phones]) => phones.includes(leadPhone)).map(([userId]) => userId);
  return { tagIds, memberUserIds: matchedUserIds };
}
