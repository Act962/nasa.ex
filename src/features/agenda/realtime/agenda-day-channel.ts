// Canal do painel do dia (spec 0192, RF-8): um por empresa; avisa que um agendamento mudou e a tela recarrega.

export const AGENDA_DAY_CHANNEL_PREFIX = "private-agenda-day-";
export const AGENDA_DAY_CHANGED_EVENT = "appointment-changed";

export const agendaDayChannelName = (organizationId: string) => `${AGENDA_DAY_CHANNEL_PREFIX}${organizationId}`;

export function agendaDayOrganizationIdFromChannel(channel: string): string | null {
  if (!channel.startsWith(AGENDA_DAY_CHANNEL_PREFIX)) return null;
  return channel.slice(AGENDA_DAY_CHANNEL_PREFIX.length) || null;
}
