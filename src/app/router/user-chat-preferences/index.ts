import { getUserChatPreferences } from "./get";
import { getConversationFilters } from "./get-conversation-filters";
import { saveConversationFilters } from "./save-conversation-filters";
import { updateUserChatPreferences } from "./update";

export const userChatPreferencesRoutes = {
  get: getUserChatPreferences,
  update: updateUserChatPreferences,
  getConversationFilters,
  saveConversationFilters,
};
