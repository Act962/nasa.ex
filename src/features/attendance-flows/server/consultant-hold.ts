import "server-only";
import prisma from "@/lib/prisma";
import { isHumanReplyRecent } from "@/features/org-defaults/lib/attendance/ai-hold";
import { isHumanAttendingNow } from "@/features/org-defaults/lib/attendance/state";
import { parseAiCapabilities } from "@/features/tracking-chat-ai/lib/capabilities";

// Consultor conversando segura o fluxo novo (spec 0139, CB-19): o mesmo prazo da IA do funil ("IA continua se o
// atendente sumir", spec 0113, revisão 9.1) e o estado de atendimento decidem. Se ele sumir, a checagem do fim do
// prazo abre o fluxo (`runHumanAbsentCheck`).

export async function isFlowHeldByConsultant(leadId: string, now: Date = new Date()): Promise<boolean> {
  const lead = await prisma.lead.findUnique({
    where: { id: leadId },
    select: {
      lastHumanReplyAt: true,
      // O prazo é do funil do número da conversa: o lead pode ter mudado de funil (CB-20).
      conversation: { select: { tracking: { select: { aiSettings: { select: { capabilities: true } } } } } },
    },
  });
  if (!lead?.lastHumanReplyAt) return false;
  const { inServiceAiMinutes } = parseAiCapabilities(lead.conversation?.tracking.aiSettings?.capabilities).attendance;
  if (!isHumanReplyRecent(lead.lastHumanReplyAt, now, inServiceAiMinutes)) return false;
  // Atendimento finalizado ou IA que assumiu depois do consultor liberam o fluxo na hora. Fora do estado de
  // atendimento (`null`), vale só o prazo.
  return (await isHumanAttendingNow(leadId)) !== false;
}
