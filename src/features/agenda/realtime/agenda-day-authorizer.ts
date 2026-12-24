import prisma from "@/lib/prisma";
import type { ChannelAuthorizer } from "@/lib/realtime/types";
import { AGENDA_DAY_CHANNEL_PREFIX, agendaDayOrganizationIdFromChannel } from "./agenda-day-channel";

// Só membro da empresa escuta o painel do dia dela.
export const agendaDayAuthorizer: ChannelAuthorizer = {
  matches(channel: string): boolean {
    return channel.startsWith(AGENDA_DAY_CHANNEL_PREFIX);
  },

  async authorize(channel: string, userId: string): Promise<boolean> {
    const organizationId = agendaDayOrganizationIdFromChannel(channel);
    if (!organizationId) return false;
    const member = await prisma.member.findFirst({ where: { userId, organizationId }, select: { id: true } });
    return Boolean(member);
  },
};
