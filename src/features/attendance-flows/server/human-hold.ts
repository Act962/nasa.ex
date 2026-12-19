import "server-only";
import prisma from "@/lib/prisma";
import { isHumanReplyRecent } from "@/features/org-defaults/lib/attendance/ai-hold";
import { parseAiCapabilities } from "@/features/tracking-chat-ai/lib/capabilities";

// O "Agente de IA" do fluxo se cala enquanto um atendente conversa, com o mesmo prazo da IA do funil
// ("IA continua se o atendente sumir", spec 0113, revisão 9.1). Sem isso a IA respondia por cima do consultor.

export interface HumanHold {
  lastHumanReplyAt: Date | null;
  inServiceAiMinutes: number;
}

export async function loadHumanHold(leadId: string, trackingId: string): Promise<HumanHold> {
  const [lead, aiSettings] = await Promise.all([
    prisma.lead.findUnique({ where: { id: leadId }, select: { lastHumanReplyAt: true } }),
    prisma.aiSettings.findUnique({ where: { trackingId }, select: { capabilities: true } }),
  ]);
  return {
    lastHumanReplyAt: lead?.lastHumanReplyAt ?? null,
    inServiceAiMinutes: parseAiCapabilities(aiSettings?.capabilities).attendance.inServiceAiMinutes,
  };
}

export function isHeldByHuman(hold: HumanHold, now: Date): boolean {
  return isHumanReplyRecent(hold.lastHumanReplyAt, now, hold.inServiceAiMinutes);
}

export function hasHumanRepliedSince(hold: HumanHold, sinceIso: string): boolean {
  const since = Date.parse(sinceIso);
  if (!hold.lastHumanReplyAt || Number.isNaN(since)) return false;
  return hold.lastHumanReplyAt.getTime() > since;
}
