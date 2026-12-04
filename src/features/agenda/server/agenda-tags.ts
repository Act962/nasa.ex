import "server-only";
import prisma from "@/lib/prisma";
import { applyTagsByAi } from "@/features/tracking-chat-ai/lib/apply-tags-by-ai";

// Etiquetas da agenda no lead (spec 0166): entram quando o horário é gravado e saem quando ele é cancelado, para que
// marcar de novo dispare outra vez os gatilhos "Lead com Tag".

/**
 * Só as que faltam: reaplicar dispararia os gatilhos de novo a cada remarcação. Chamar depois de gravar o horário;
 * falha aqui não desfaz o agendamento.
 */
export async function addAgendaTags(leadId: string, tags: { id: string }[]) {
  if (tags.length === 0) return;
  try {
    const tagIds = tags.map((tag) => tag.id);
    const existing = await prisma.leadTag.findMany({ where: { leadId, tagId: { in: tagIds } }, select: { tagId: true } });
    const existingIds = new Set(existing.map((leadTag) => leadTag.tagId));
    const missingTagIds = tagIds.filter((tagId) => !existingIds.has(tagId));
    if (missingTagIds.length > 0) await applyTagsByAi({ leadId, tagIds: missingTagIds });
  } catch (error) {
    console.warn("[agenda] etiquetas da agenda não aplicadas", leadId, error);
  }
}

/** Cancelou e não tem outro horário ativo nessa agenda: as etiquetas dela saem do lead. */
export async function removeAgendaTagsAfterCancel(appointmentId: string) {
  try {
    const appointment = await prisma.appointment.findUnique({
      where: { id: appointmentId },
      select: { leadId: true, agendaId: true, agenda: { select: { tags: { select: { id: true } } } } },
    });
    if (!appointment?.leadId || appointment.agenda.tags.length === 0) return;
    const hasOtherActive = await prisma.appointment.findFirst({
      where: {
        id: { not: appointmentId },
        leadId: appointment.leadId,
        agendaId: appointment.agendaId,
        status: { in: ["PENDING", "CONFIRMED"] },
        endsAt: { gt: new Date() },
      },
      select: { id: true },
    });
    if (hasOtherActive) return;
    await prisma.leadTag.deleteMany({
      where: { leadId: appointment.leadId, tagId: { in: appointment.agenda.tags.map((tag) => tag.id) } },
    });
  } catch (error) {
    console.warn("[agenda] etiquetas da agenda não removidas", appointmentId, error);
  }
}
