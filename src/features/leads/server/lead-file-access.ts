import "server-only";
import prisma from "@/lib/prisma";

/**
 * Lead cujos arquivos a pessoa pode ler, enviar ou apagar: só quem participa do funil do lead, a mesma regra do
 * `leads.update`. Não usa a empresa ativa: a visão "Todas as empresas" do chat abre lead de outra empresa da pessoa.
 */
export function findLeadForParticipant(leadId: string, userId: string) {
  return prisma.lead.findFirst({
    where: { id: leadId, tracking: { participants: { some: { userId } } } },
    select: { id: true, trackingId: true, tracking: { select: { organizationId: true } } },
  });
}
