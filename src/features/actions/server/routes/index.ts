import { createAction } from "./create";
import { transcribeActionAudio } from "./transcribe-audio";
import { addActionAttachment } from "./add-attachment";
import { appendActionDescription } from "./append-description";
import { getAction } from "./get";
import { listActionForms } from "./forms/list-forms";
import { attachFormToAction } from "./forms/attach-form";
import { detachFormFromAction } from "./forms/detach-form";
import { listActionByColumn } from "./list-action-by-column";
import { listActionByWorkspace } from "./list-action-by-workspace";
import { searchActions } from "./search-actions";
import { reorderAction } from "./reorder";
import { updateAction } from "./update";
import { toggleDone } from "./toggle-done";
import { deleteAction } from "./delete";
import { createSubAction } from "./create-sub-action";
import { updateSubAction } from "./update-sub-action";
import { deleteSubAction } from "./delete-sub-action";
import { createStep, deleteStep, updateStep } from "./sub-action-steps";
import { addResponsible } from "./add-responsible";
import { removeResponsible } from "./remove-responsible";
import { addSubActionResponsible } from "./add-sub-action-responsible";
import { removeSubActionResponsible } from "./remove-sub-action-responsible";
import { promoteSubAction } from "./promote-sub-action";
import { reorderSubActions } from "./reorder-sub-actions";
import { createSubActionGroup } from "./create-sub-action-group";
import { updateSubActionGroup } from "./update-sub-action-group";
import { deleteSubActionGroup } from "./delete-sub-action-group";
import { reorderSubActionGroups } from "./reorder-sub-action-groups";

import { getAnalytics } from "./get-analytics";
import { listAnalyticsDetails } from "./list-analytics-details";
import { requestActionDelivery } from "./request-action-delivery";
import { listRecentActions } from "./list-recent";
import { addParticipant } from "./add-participant";
import { removeParticipant } from "./remove-participant";
import { getWorkspaceCalendar } from "./get-workspace-calendar";
import { actionChatRoutes } from "./chat";
import { toggleFavoriteGlobal } from "./toggle-favorite-global";
import { toggleFavoritePersonal } from "./toggle-favorite-personal";
import { listFavorites } from "./list-favorites";
import { shareActionWithOrgs } from "./share-with-orgs";

export const actionRoutes = {
  getAnalytics,
  listAnalyticsDetails,
  requestActionDelivery,
  listRecent: listRecentActions,
  create: createAction,
  transcribeAudio: transcribeActionAudio,
  addAttachment: addActionAttachment,
  appendDescription: appendActionDescription,
  listByColumn: listActionByColumn,
  listByWorkspace: listActionByWorkspace,
  searchActions,
  reorder: reorderAction,
  get: getAction,
  forms: {
    list: listActionForms,
    attach: attachFormToAction,
    detach: detachFormFromAction,
  },
  update: updateAction,
  toggleDone,
  delete: deleteAction,
  createSubAction,
  updateSubAction,
  deleteSubAction,
  steps: { create: createStep, update: updateStep, delete: deleteStep },
  addResponsible,
  removeResponsible,
  addSubActionResponsible,
  removeSubActionResponsible,
  promoteSubAction,
  reorderSubActions,
  createSubActionGroup,
  updateSubActionGroup,
  deleteSubActionGroup,
  reorderSubActionGroups,
  addParticipant,
  removeParticipant,
  getWorkspaceCalendar,
  chat: actionChatRoutes,
  toggleFavoriteGlobal,
  toggleFavoritePersonal,
  listFavorites,
  shareWithOrgs: shareActionWithOrgs,
};
