import { z } from "zod";
import { CONVERSATION_CHANNEL_FILTERS } from "../utils/channel-filter";
import {
  DEFAULT_CONVERSATION_SORT_BY,
  DEFAULT_CONVERSATION_SORT_DIRECTION,
} from "./conversation-filters-state";
import { CONVERSATION_SORT_BY } from "./conversation-list-order";
import { isAllTrackingsSelection } from "./unified-chat";

// Filtros da lista de conversas salvos por pessoa, um conjunto por funil (spec 0191).

const MAX_SELECTED_TAGS = 200;
const idSchema = z.string().min(1).max(100);

export const savedConversationFiltersSchema = z.object({
  statusId: idSchema.nullable(),
  statusFlows: z.array(z.enum(["NEW", "ACTIVE", "WAITING", "FINISHED"])).max(4),
  temperatures: z.array(z.enum(["COLD", "WARM", "HOT", "VERY_HOT"])).max(4),
  channel: z.enum(["ALL", ...CONVERSATION_CHANNEL_FILTERS]),
  socialChannelId: idSchema.nullable(),
  tagIds: z.array(idSchema).max(MAX_SELECTED_TAGS),
  favoritesOnly: z.boolean(),
  archivedOnly: z.boolean(),
  responsibleEmail: z.string().max(320).nullable(),
  sortBy: z.enum(CONVERSATION_SORT_BY),
  sortDirection: z.enum(["asc", "desc"]),
});

export type SavedConversationFilters = z.infer<typeof savedConversationFiltersSchema>;
export type SavedConversationFiltersByScope = Record<string, SavedConversationFilters>;

/** Funil, "Todas as empresas" ou "Todos os funis" + empresa. */
export const conversationFiltersScopeKeySchema = z.string().min(1).max(200);

export const DEFAULT_SAVED_CONVERSATION_FILTERS: SavedConversationFilters = {
  statusId: null,
  statusFlows: [],
  temperatures: [],
  channel: "ALL",
  socialChannelId: null,
  tagIds: [],
  favoritesOnly: false,
  archivedOnly: false,
  responsibleEmail: null,
  sortBy: DEFAULT_CONVERSATION_SORT_BY,
  sortDirection: DEFAULT_CONVERSATION_SORT_DIRECTION,
};

export function isSortDefault(filters: SavedConversationFilters): boolean {
  return (
    filters.sortBy === DEFAULT_CONVERSATION_SORT_BY &&
    filters.sortDirection === DEFAULT_CONVERSATION_SORT_DIRECTION
  );
}

export function hasSavedFilters(filters: SavedConversationFilters): boolean {
  return Boolean(
    filters.statusId ||
      filters.statusFlows.length ||
      filters.temperatures.length ||
      filters.channel !== "ALL" ||
      filters.tagIds.length ||
      filters.favoritesOnly ||
      filters.archivedOnly ||
      filters.responsibleEmail ||
      !isSortDefault(filters),
  );
}

/** Lê o JSON do banco descartando só o funil com formato que não reconhece mais. */
export function parseSavedConversationFilters(stored: unknown): SavedConversationFiltersByScope {
  if (!stored || typeof stored !== "object" || Array.isArray(stored)) return {};
  return Object.fromEntries(
    Object.entries(stored).flatMap(([scopeKey, filters]) => {
      const parsed = savedConversationFiltersSchema.safeParse(filters);
      return parsed.success ? [[scopeKey, parsed.data]] : [];
    }),
  );
}

/** "Todos os funis" é uma visão por empresa: sem ela na chave, uma empresa herdaria o filtro da outra. */
export function toConversationFiltersScopeKey(
  selectedTracking: string,
  activeOrganizationId: string | undefined,
): string | null {
  if (!selectedTracking) return null;
  if (!isAllTrackingsSelection(selectedTracking)) return selectedTracking;
  return activeOrganizationId ? `${selectedTracking}:${activeOrganizationId}` : null;
}
