import { searchLeads } from "./search";
import { createLead } from "./create-lead";
import { updateLead } from "./update";
import { deleteLead } from "./delete";
import { addLeadFirst } from "./add-lead-to-first";
import { addLeadLast } from "./add-lead-to-last";
// import { updateLeadOrder } from "./update-order";
import { getLead } from "./get";
import { listLead } from "./list";
import { leadSegments } from "./segments";
import { leadMetricsSummary } from "./metrics-summary";
import { createLeadWithTags } from "./create-lead-with-tags";
import { updateLeadAction } from "./update-action";
import { archiveLead } from "./archive";
import { setArchived as setLeadArchived } from "./set-archived";
import { toggleFavorite as toggleLeadFavorite } from "./toggle-favorite";
import { listActionsByLead } from "./list-actions";
import { createActionByLead } from "./create-action-by-lead";
import { updateActionByLead } from "./update-action-by-lead";
import { listLeadByWhats } from "./list-lead-by-whats";
import { listLeadWithoutConversation } from "./list-without-conversation";
import { updateNewOrder } from "./update-new-order";
import { listLeadsByStatus } from "./get-many";
import { updateManyStatusLead } from "./update-many-status";
import { listLeadFiles } from "./list-files";
import { createLeadFile } from "./create-file";
import { deleteLeadFile } from "./delete-file";
import { updateWhatsappTagsLead } from "./update-whatsapp-labels";
import { addTagsToLead } from "./add-tags";
import { addHistoricLead } from "./add-historic-lead";
import { listHistoric } from "./list-historic";
import { removeTagsFromLead } from "./remove-tags-from-lead";
import { importLeadsBatch } from "./import-lead";
import { exportLeads } from "./export-leads";
import { getLeadJourney } from "./journey/get";
import { listFormResponsesByLead } from "./list-form-responses";
import { listResponsesOfForm } from "./list-responses-of-form";
import { generateLeadPublicLink } from "./generate-public-link";
import { getLeadByPublicToken } from "./get-by-public-token";
import { getLeadPrefillByToken } from "./get-prefill-by-token";
import { listAllAttachments } from "./list-all-attachments";
import {
  getChatSidebarSummary,
  listLeadAppointments,
  listLeadCampaigns,
  listLeadCommandRuns,
} from "./chat-sidebar";
import { auditLead, getLeadMetrics } from "./metrics";
import { listLeadTriggers, saveLeadTrigger } from "./triggers";
import { listAttachmentsByToken } from "./list-attachments-by-token";
import { listLeadProducts } from "./list-products";
import { listLeadBirthdays, updateLeadBirthDate } from "./birthday";
import { detectMergeConflicts } from "./detect-merge-conflicts";
import {
  commentOnLeadClientJourney,
  addClientJourneyStage,
  createClientJourneyBoard,
  deleteClientJourneyStage,
  getClientJourneyConfig,
  reorderClientJourneyStages,
  saveClientJourneyStage,
  setClientJourneyBoardFlag,
  updateClientJourneyBoard,
  getLeadClientPanel,
  getClientJourneyBoard,
  getClientJourneyHome,
  getNewClientJourneyOptions,
  searchClientJourneyLeads,
  attachLeadClientJourneyFile,
  getPublicLeadClientJourney,
  moveLeadClientJourneyStage,
  startLeadClientJourney,
  updateClientPanelLabels,
  updateLeadClientJourneyItem,
} from "./client-panel";
import { mergeLeads } from "./merge-leads";

export const leadRoutes = {
  list: listLead,
  segments: leadSegments,
  metricsSummary: leadMetricsSummary,
  get: getLead,
  search: searchLeads,
  create: createLead,
  createWithTags: createLeadWithTags,
  update: updateLead,
  delete: deleteLead,
  addToFirst: addLeadFirst,
  addToLast: addLeadLast,
  // updateOrder: updateLeadOrder,
  updateAction: updateLeadAction,
  archive: archiveLead,
  setArchived: setLeadArchived,
  toggleFavorite: toggleLeadFavorite,
  listActions: listActionsByLead,
  createAction: createActionByLead,
  updateActionByLead: updateActionByLead,
  listLeadByWhats: listLeadByWhats,
  listLeadWithoutConversation: listLeadWithoutConversation,
  updateNewOrder: updateNewOrder,
  listLeadsByStatus,
  updateManyStatus: updateManyStatusLead,
  listFiles: listLeadFiles,
  listProducts: listLeadProducts,
  updateBirthDate: updateLeadBirthDate,
  listBirthdays: listLeadBirthdays,
  createFile: createLeadFile,
  deleteFile: deleteLeadFile,
  updateWhatsappTags: updateWhatsappTagsLead,
  addTags: addTagsToLead,
  removeTags: removeTagsFromLead,
  addHistoricLead: addHistoricLead,
  listHistoric: listHistoric,
  importLead: importLeadsBatch,
  exportLeads: exportLeads,
  getJourney: getLeadJourney,
  listFormResponses: listFormResponsesByLead,
  listResponsesOfForm: listResponsesOfForm,
  generatePublicLink: generateLeadPublicLink,
  getByPublicToken: getLeadByPublicToken,
  getPrefillByToken: getLeadPrefillByToken,
  listAllAttachments,
  getChatSidebarSummary,
  listLeadAppointments,
  listLeadCampaigns,
  listLeadCommandRuns,
  getMetrics: getLeadMetrics,
  auditLead,
  listTriggers: listLeadTriggers,
  saveTrigger: saveLeadTrigger,
  clientPanel: {
    get: getLeadClientPanel,
    home: getClientJourneyHome,
    board: getClientJourneyBoard,
    search: searchClientJourneyLeads,
    attachFile: attachLeadClientJourneyFile,
    publicJourney: getPublicLeadClientJourney,
    start: startLeadClientJourney,
    moveStage: moveLeadClientJourneyStage,
    comment: commentOnLeadClientJourney,
    updateItem: updateLeadClientJourneyItem,
    config: {
      get: getClientJourneyConfig,
      newOptions: getNewClientJourneyOptions,
      createBoard: createClientJourneyBoard,
      setBoardFlag: setClientJourneyBoardFlag,
      updateBoard: updateClientJourneyBoard,
      addStage: addClientJourneyStage,
      saveStage: saveClientJourneyStage,
      deleteStage: deleteClientJourneyStage,
      reorderStages: reorderClientJourneyStages,
    },
    updateLabels: updateClientPanelLabels,
  },
  listAttachmentsByToken,
  detectMergeConflicts,
  mergeLeads,
};

