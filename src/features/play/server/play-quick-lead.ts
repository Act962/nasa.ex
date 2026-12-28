import "server-only";
import prisma from "@/lib/prisma";
import { leadPhoneVariants, normalizeWhatsappPhoneBr } from "@/utils/format-phone";

// Banco de leads da empresa no cadastro rápido (spec 0204, RF-17): reaproveita o lead pelo telefone, primeiro no
// funil do jogo e depois em qualquer funil da empresa; só cria quando ninguém tem esse telefone.

export type QuickPlayer = { name: string; phone: string; email: string | null };

export async function findOrCreatePlayLead(params: {
  organizationId: string;
  trackingId: string;
  statusId: string | null;
  player: QuickPlayer;
}): Promise<{ leadId: string; leadName: string; isNewLead: boolean } | null> {
  const phone = normalizeWhatsappPhoneBr(params.player.phone);
  if (!phone) return null;
  const variants = leadPhoneVariants(phone);
  const phoneFilter = { in: variants.length > 0 ? variants : [phone] };

  const existing =
    (await prisma.lead.findFirst({ where: { trackingId: params.trackingId, phone: phoneFilter }, orderBy: { createdAt: "asc" }, select: { id: true, name: true, email: true } })) ??
    (await prisma.lead.findFirst({
      where: { phone: phoneFilter, tracking: { organizationId: params.organizationId } },
      orderBy: { createdAt: "asc" },
      select: { id: true, name: true, email: true },
    }));
  if (existing) {
    if (!existing.email && params.player.email) await prisma.lead.update({ where: { id: existing.id }, data: { email: params.player.email } });
    return { leadId: existing.id, leadName: existing.name, isNewLead: false };
  }

  // Coluna escolhida no jogo; apagada ou de outro funil, cai na primeira coluna do funil.
  const chosenStatus = params.statusId
    ? await prisma.status.findFirst({ where: { id: params.statusId, trackingId: params.trackingId }, select: { id: true } })
    : null;
  const status = chosenStatus ?? (await prisma.status.findFirst({ where: { trackingId: params.trackingId }, orderBy: { order: "asc" }, select: { id: true } }));
  if (!status) return null;

  const lead = await prisma.lead.create({
    data: { name: params.player.name, phone, email: params.player.email, trackingId: params.trackingId, statusId: status.id, source: "PLAY" },
    select: { id: true, name: true },
  });
  return { leadId: lead.id, leadName: lead.name, isNewLead: true };
}
