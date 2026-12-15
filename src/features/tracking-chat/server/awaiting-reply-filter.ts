import "server-only";
import prisma from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";

/**
 * Lead esperando: mandou algo (`lastInboundAt`) e ninguém respondeu depois. Mesma régua do contador do chat e do
 * alerta "lead esperando" do ASTRO (spec 0029). Função porque `prisma.lead.fields` precisa do cliente já carregado.
 */
export function awaitingReplyFilter(): Prisma.LeadWhereInput {
  return {
    isArchived: false,
    lastInboundAt: { not: null },
    OR: [{ lastOutboundAt: null }, { lastOutboundAt: { lt: prisma.lead.fields.lastInboundAt } }],
  };
}
