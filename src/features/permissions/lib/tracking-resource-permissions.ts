import type { PermissionAction } from "./app-permission-catalog";

// Procedures do Tracking conferidas por recurso (spec 0201, Etapa 2). Chave = nome dentro do router.
type Requirement = [resourceKey: string, action: PermissionAction];

export const TRACKING_ROUTER_PERMISSIONS: Record<string, Requirement> = {
  create: ["tracking:funis", "canCreate"],
  update: ["tracking:funis", "canEdit"],
  reorder: ["tracking:funis", "canEdit"],
  updateCardConfig: ["tracking:funis", "canEdit"],
  updateIdleAutomation: ["tracking:funis", "canEdit"],
  delete: ["tracking:funis", "canDelete"],
  addParticipant: ["tracking:participantes", "canEdit"],
  removeParticipant: ["tracking:participantes", "canEdit"],
};

export const LEADS_ROUTER_PERMISSIONS: Record<string, Requirement> = {
  create: ["tracking:leads", "canCreate"],
  createWithTags: ["tracking:leads", "canCreate"],
  importLead: ["tracking:leads", "canCreate"],
  update: ["tracking:leads", "canEdit"],
  updateBirthDate: ["tracking:leads", "canEdit"],
  addTags: ["tracking:leads", "canEdit"],
  removeTags: ["tracking:leads", "canEdit"],
  updateNewOrder: ["tracking:mover-lead", "canEdit"],
  updateManyStatus: ["tracking:mover-lead", "canEdit"],
  addToFirst: ["tracking:mover-lead", "canEdit"],
  addToLast: ["tracking:mover-lead", "canEdit"],
  delete: ["tracking:excluir-lead", "canDelete"],
  archive: ["tracking:excluir-lead", "canDelete"],
  setArchived: ["tracking:excluir-lead", "canDelete"],
  mergeLeads: ["tracking:excluir-lead", "canDelete"],
  exportLeads: ["tracking:exportar", "canView"],
};

export const TAGS_ROUTER_PERMISSIONS: Record<string, Requirement> = {
  createTag: ["tracking:tags", "canCreate"],
  updateTag: ["tracking:tags", "canEdit"],
  mergeDuplicateTags: ["tracking:tags", "canEdit"],
  deleteTag: ["tracking:tags", "canDelete"],
  purgeTag: ["tracking:tags", "canDelete"],
};

export const TAG_GROUPS_ROUTER_PERMISSIONS: Record<string, Requirement> = {
  create: ["tracking:tags", "canCreate"],
  update: ["tracking:tags", "canEdit"],
  reorder: ["tracking:tags", "canEdit"],
  delete: ["tracking:tags", "canDelete"],
};

export const STATUS_ROUTER_PERMISSIONS: Record<string, Requirement> = {
  create: ["tracking:colunas", "canCreate"],
  update: ["tracking:colunas", "canEdit"],
  updateNewOrder: ["tracking:colunas", "canEdit"],
  delete: ["tracking:colunas", "canDelete"],
};

/** Ferramentas do MCP do Tracking conferidas pelo mesmo recurso da tela. Consultas seguem o "Ver" do app. */
export const TRACKING_MCP_TOOL_PERMISSIONS: Record<string, Requirement> = {
  tracking_create_lead: ["tracking:leads", "canCreate"],
  tracking_update_lead: ["tracking:leads", "canEdit"],
  tracking_update_tags: ["tracking:leads", "canEdit"],
  tracking_add_note: ["tracking:leads", "canEdit"],
  tracking_close_lead: ["tracking:leads", "canEdit"],
  tracking_move_lead: ["tracking:mover-lead", "canEdit"],
  tracking_trash_lead: ["tracking:excluir-lead", "canDelete"],
  tracking_create_tracking: ["tracking:funis", "canCreate"],
  tracking_update_tracking: ["tracking:funis", "canEdit"],
  tracking_archive_tracking: ["tracking:funis", "canDelete"],
  tracking_add_participants: ["tracking:participantes", "canEdit"],
  tracking_remove_participant: ["tracking:participantes", "canEdit"],
  tracking_create_column: ["tracking:colunas", "canCreate"],
  tracking_update_column: ["tracking:colunas", "canEdit"],
  tracking_delete_column: ["tracking:colunas", "canDelete"],
  tracking_create_tag: ["tracking:tags", "canCreate"],
  tracking_update_tag: ["tracking:tags", "canEdit"],
  tracking_archive_tag: ["tracking:tags", "canDelete"],
};

// Chat e Formulários (spec 0201, Etapa 2). Financeiro tem acesso próprio por pessoa (spec 0165): não entra aqui.
export const MESSAGE_ROUTER_PERMISSIONS: Record<string, Requirement> = {
  ...Object.fromEntries(
    ["create", "createTemplate", "createWithImage", "createWithSticker", "createWithFile", "createWithVideo", "createAudio", "createWithButtons", "createLocation", "createContact"].map(
      (procedureName): [string, Requirement] => [procedureName, ["chat:responder", "canCreate"]],
    ),
  ),
  edit: ["chat:responder", "canEdit"],
  forward: ["chat:responder", "canCreate"],
  delete: ["chat:apagar-mensagem", "canDelete"],
  export: ["chat:exportar", "canView"],
};

export const CONVERSATION_ROUTER_PERMISSIONS: Record<string, Requirement> = {
  create: ["chat:iniciar", "canCreate"],
  startByPhone: ["chat:iniciar", "canCreate"],
  importExistingChats: ["chat:iniciar", "canCreate"],
  startFromGroupParticipant: ["chat:iniciar", "canCreate"],
};

export const SCRIPTS_ROUTER_PERMISSIONS: Record<string, Requirement> = {
  create: ["chat:respostas-rapidas", "canCreate"],
  update: ["chat:respostas-rapidas", "canEdit"],
  delete: ["chat:respostas-rapidas", "canDelete"],
};

export const RODIZIO_ROUTER_PERMISSIONS: Record<string, Requirement> = {
  finishLead: ["chat:encerrar", "canEdit"],
};

export const FORM_ROUTER_PERMISSIONS: Record<string, Requirement> = {
  create: ["formularios:formularios", "canCreate"],
  update: ["formularios:formularios", "canEdit"],
  delete: ["formularios:formularios", "canDelete"],
  PublishForm: ["formularios:publicar", "canEdit"],
  togglePublicOnSpace: ["formularios:publicar", "canEdit"],
  createResponseForLead: ["formularios:respostas", "canCreate"],
  updateResponse: ["formularios:respostas", "canEdit"],
  updateResponseLabel: ["formularios:respostas", "canEdit"],
  cancelResponse: ["formularios:respostas", "canDelete"],
};

/** Ferramentas do MCP de Chat e Formulários pelo mesmo recurso da tela. */
export const CHAT_FORMS_MCP_TOOL_PERMISSIONS: Record<string, Requirement> = {
  chat_set_attendance_state: ["chat:encerrar", "canEdit"],
  chat_set_ai: ["tracking:leads", "canEdit"],
  forms_create_form: ["formularios:formularios", "canCreate"],
  forms_update_form: ["formularios:formularios", "canEdit"],
  forms_add_fields: ["formularios:formularios", "canEdit"],
  forms_update_field: ["formularios:formularios", "canEdit"],
  forms_move_field: ["formularios:formularios", "canEdit"],
  forms_remove_field: ["formularios:formularios", "canEdit"],
  forms_delete_form: ["formularios:formularios", "canDelete"],
  forms_set_published: ["formularios:publicar", "canEdit"],
};

// Workspace (spec 0201, Etapa 2).
export const WORKSPACE_ROUTER_PERMISSIONS: Record<string, Requirement> = {
  create: ["workspace:workspaces", "canCreate"],
  update: ["workspace:workspaces", "canEdit"],
  delete: ["workspace:workspaces", "canDelete"],
  createFolder: ["workspace:workspaces", "canCreate"],
  deleteFolder: ["workspace:workspaces", "canDelete"],
  createColumn: ["workspace:colunas", "canCreate"],
  updateColumn: ["workspace:colunas", "canEdit"],
  deleteColumn: ["workspace:colunas", "canDelete"],
  addMember: ["workspace:membros", "canEdit"],
  removeMember: ["workspace:membros", "canEdit"],
  createTag: ["workspace:tags", "canCreate"],
  updateTag: ["workspace:tags", "canEdit"],
  deleteTag: ["workspace:tags", "canDelete"],
  addTagToAction: ["workspace:acoes", "canEdit"],
  removeTagFromAction: ["workspace:acoes", "canEdit"],
  updateActionFields: ["workspace:acoes", "canEdit"],
  copyAction: ["workspace:acoes", "canCreate"],
  moveAction: ["workspace:mover-acao", "canEdit"],
  moveActions: ["workspace:mover-acao", "canEdit"],
  shareAction: ["workspace:compartilhar", "canEdit"],
  approveShare: ["workspace:compartilhar", "canEdit"],
  rejectShare: ["workspace:compartilhar", "canEdit"],
  removeFileAction: ["workspace:acoes", "canEdit"],
  archiveActions: ["workspace:excluir-acao", "canDelete"],
  deleteActions: ["workspace:excluir-acao", "canDelete"],
};

export const ACTION_ROUTER_PERMISSIONS: Record<string, Requirement> = {
  create: ["workspace:acoes", "canCreate"],
  addAttachment: ["workspace:acoes", "canEdit"],
  appendDescription: ["workspace:acoes", "canEdit"],
  update: ["workspace:acoes", "canEdit"],
  toggleDone: ["workspace:acoes", "canEdit"],
  createSubAction: ["workspace:acoes", "canEdit"],
  updateSubAction: ["workspace:acoes", "canEdit"],
  deleteSubAction: ["workspace:acoes", "canEdit"],
  addResponsible: ["workspace:acoes", "canEdit"],
  removeResponsible: ["workspace:acoes", "canEdit"],
  addSubActionResponsible: ["workspace:acoes", "canEdit"],
  removeSubActionResponsible: ["workspace:acoes", "canEdit"],
  promoteSubAction: ["workspace:acoes", "canEdit"],
  reorderSubActions: ["workspace:acoes", "canEdit"],
  createSubActionGroup: ["workspace:acoes", "canEdit"],
  updateSubActionGroup: ["workspace:acoes", "canEdit"],
  deleteSubActionGroup: ["workspace:acoes", "canEdit"],
  reorderSubActionGroups: ["workspace:acoes", "canEdit"],
  addParticipant: ["workspace:acoes", "canEdit"],
  removeParticipant: ["workspace:acoes", "canEdit"],
  reorder: ["workspace:mover-acao", "canEdit"],
  delete: ["workspace:excluir-acao", "canDelete"],
  shareWithOrgs: ["workspace:compartilhar", "canEdit"],
};

export const COLUMN_ROUTER_PERMISSIONS: Record<string, Requirement> = {
  create: ["workspace:colunas", "canCreate"],
  update: ["workspace:colunas", "canEdit"],
  updateNewOrder: ["workspace:colunas", "canEdit"],
};

export const WORKSPACE_MCP_TOOL_PERMISSIONS: Record<string, Requirement> = {
  workspace_create_action: ["workspace:acoes", "canCreate"],
  workspace_update_action: ["workspace:acoes", "canEdit"],
  workspace_set_done: ["workspace:acoes", "canEdit"],
  workspace_update_people: ["workspace:acoes", "canEdit"],
  workspace_update_tags: ["workspace:acoes", "canEdit"],
  workspace_add_checklist_item: ["workspace:acoes", "canEdit"],
  workspace_update_checklist_item: ["workspace:acoes", "canEdit"],
  workspace_update_checklist_steps: ["workspace:acoes", "canEdit"],
  workspace_remove_checklist_item: ["workspace:acoes", "canEdit"],
  workspace_add_comment: ["workspace:acoes", "canEdit"],
  workspace_move_action: ["workspace:mover-acao", "canEdit"],
  workspace_archive_action: ["workspace:excluir-acao", "canDelete"],
  workspace_create_workspace: ["workspace:workspaces", "canCreate"],
  workspace_create_column: ["workspace:colunas", "canCreate"],
  workspace_update_column: ["workspace:colunas", "canEdit"],
  workspace_delete_column: ["workspace:colunas", "canDelete"],
  workspace_create_tag: ["workspace:tags", "canCreate"],
  workspace_update_tag: ["workspace:tags", "canEdit"],
  workspace_delete_tag: ["workspace:tags", "canDelete"],
};
