import { listChecklistInstances } from "./list-instances";
import { listChecklistGroups } from "./list-groups";
import { getWorkspaceChecklistSettings } from "./get-workspace-settings";
import { updateWorkspaceChecklistSettings } from "./update-workspace-settings";
import { getActionChecklistBroadcast } from "./get-action-checklist";
import { updateActionChecklistGroup } from "./update-action-group";
import { sendActionChecklist } from "./send-action-checklist";

export const checklistBroadcastRoutes = {
  listInstances: listChecklistInstances,
  listGroups: listChecklistGroups,
  getWorkspaceSettings: getWorkspaceChecklistSettings,
  updateWorkspaceSettings: updateWorkspaceChecklistSettings,
  getActionChecklist: getActionChecklistBroadcast,
  updateActionGroup: updateActionChecklistGroup,
  sendActionChecklist,
};
