import "server-only";
import prisma from "@/lib/prisma";
import { resolveOutboundProvider } from "@/features/tracking-chat/lib/providers";

/** Número e tracking por onde o aviso sai: o número liberado da pessoa e um funil habilitado para o ASTRO. */
export async function resolveNoticeChannel(params: { userId: string; organizationId: string }) {
  const binding = await prisma.userWhatsappBinding.findFirst({
    where: { userId: params.userId, organizationId: params.organizationId, isActive: true, botConfig: { isActive: true } },
    select: { phoneE164: true, organizationBotConfigId: true },
  });
  if (!binding) return null;
  const enabledTracking = await prisma.astroBotTracking.findFirst({
    where: { botConfigId: binding.organizationBotConfigId, tracking: { isArchived: false } },
    orderBy: { createdAt: "asc" },
    select: { trackingId: true },
  });
  return enabledTracking ? { phone: binding.phoneE164, trackingId: enabledTracking.trackingId } : null;
}

/**
 * Aviso por WhatsApp a um membro, pelo número liberado dele no ASTRO: a resposta cai no ASTRO e não vira lead
 * (spec 0113, RF-5). Pela API oficial não sai, porque exigiria modelo aprovado da empresa.
 * `false` quando não saiu.
 */
export async function sendMemberWhatsAppNotice(params: { userId: string; organizationId: string; text: string }): Promise<boolean> {
  const channel = await resolveNoticeChannel(params).catch(() => null);
  if (!channel) return false;
  const resolved = await resolveOutboundProvider(channel.trackingId).catch(() => null);
  if (!resolved || resolved.providerId === "meta-cloud") return false;
  await resolved.provider.sendText({ kind: "text", to: channel.phone, body: params.text });
  return true;
}
