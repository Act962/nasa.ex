/** Campos da conta do Instagram que a lista e o topo da conversa mostram (spec 0179). */
export const SOCIAL_CHANNEL_BADGE_SELECT = { id: true, handle: true, displayName: true, avatarUrl: true } as const;

export interface SocialChannelBadge {
  id: string;
  handle: string | null;
  displayName: string | null;
  avatarUrl: string | null;
}

export function formatSocialChannelLabel(channel: Pick<SocialChannelBadge, "handle" | "displayName">): string {
  if (channel.handle) return `@${channel.handle.replace(/^@/, "")}`;
  return channel.displayName ?? "Instagram";
}
