import { z } from "zod";
import { base } from "@/app/middlewares/base";
import { requiredAuthMiddleware } from "@/app/middlewares/auth";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import prisma from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";
import { resolveChatListTrackingIds } from "@/features/tracking-chat/server/unified-chat-scope";

/**
 * Leads sem resposta por canal, para o contador nos ícones do Tracking Chat.
 *
 * "Sem resposta" = a última mensagem da conversa é do lead: mandou algo
 * (`lastInboundAt`) e ninguém respondeu depois (`lastOutboundAt` vazio ou
 * anterior). Mesma régua do alerta "lead esperando" do ASTRO (spec 0029).
 */
/**
 * Lead esperando: mandou algo (`lastInboundAt`) e ninguém respondeu depois.
 * Função porque `prisma.lead.fields` precisa do cliente já carregado.
 */
function awaitingReplyFilter(): Prisma.LeadWhereInput {
  return {
    isArchived: false,
    lastInboundAt: { not: null },
    OR: [
      { lastOutboundAt: null },
      { lastOutboundAt: { lt: prisma.lead.fields.lastInboundAt } },
    ],
  };
}

export const getUnansweredCounts = base
  .use(requiredAuthMiddleware)
  .input(
    z.object({
      trackingId: z.string().optional(),
      allOrganizations: z.boolean().optional(),
      allTrackings: z.boolean().optional(),
      excludedOrganizationIds: z.array(z.string()).max(200).optional(),
    }),
  )
  .handler(async ({ context, input }) => {
    // Funil de qualquer empresa da pessoa, ou todos os da visão unificada (spec 0160, RF-8).
    const trackingIds = await resolveChatListTrackingIds(context.user.id, input, context.session.activeOrganizationId);
    if (!trackingIds?.length) {
      return { byChannel: {} as Record<string, number>, byInstagramAccount: {} as Record<string, number>, total: 0 };
    }

    // Chat do site, ASTRO CHAT e pedidos do Catálogo online são gravados como WhatsApp:
    // separa pela origem do lead, igual ao filtro da lista.
    const awaitingReply = awaitingReplyFilter();

    const countBySource = (source: "IN_CHAT" | "ASTRO_CHAT" | "NERP_CATALOG") =>
      prisma.conversation.count({
        where: { trackingId: { in: trackingIds }, isActive: true, lead: { ...awaitingReply, source } },
      });
    const [groups, inChatCount, astroChatCount, catalogCount, instagramAccountGroups] = await Promise.all([
      prisma.conversation.groupBy({
        by: ["channel"],
        where: {
          trackingId: { in: trackingIds },
          isActive: true,
          lead: { ...awaitingReply, source: { notIn: ["IN_CHAT", "ASTRO_CHAT", "NERP_CATALOG"] } },
        },
        _count: { _all: true },
      }),
      countBySource("IN_CHAT"),
      countBySource("ASTRO_CHAT"),
      countBySource("NERP_CATALOG"),
      // Contador de cada conta no menu do ícone do Instagram (spec 0179, RF-7).
      prisma.conversation.groupBy({
        by: ["socialChannelId"],
        where: { trackingId: { in: trackingIds }, isActive: true, channel: "INSTAGRAM", lead: awaitingReply },
        _count: { _all: true },
      }),
    ]);

    const byChannel: Record<string, number> = {
      IN_CHAT: inChatCount,
      ASTRO_CHAT: astroChatCount,
      CATALOG: catalogCount,
    };
    let total = inChatCount + astroChatCount + catalogCount;
    for (const group of groups) {
      byChannel[group.channel] = group._count._all;
      total += group._count._all;
    }
    const byInstagramAccount: Record<string, number> = {};
    for (const group of instagramAccountGroups) {
      if (group.socialChannelId) byInstagramAccount[group.socialChannelId] = group._count._all;
    }
    return { byChannel, byInstagramAccount, total };
  });

/**
 * Total de leads esperando resposta na organização inteira — a bolinha no
 * ícone Chat do menu lateral. Somatória dos canais de todos os trackings, sem
 * abrir o app.
 */
export const getUnansweredTotal = base
  .use(requiredAuthMiddleware)
  .use(requireOrgMiddleware)
  .handler(async ({ context }) => {
    const total = await prisma.conversation.count({
      where: {
        isActive: true,
        tracking: { organizationId: context.org.id },
        lead: awaitingReplyFilter(),
      },
    });
    return { total };
  });
