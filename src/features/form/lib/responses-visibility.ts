// Quem vê as fichas de um formulário (spec 0198). Função pura: o servidor decide com ela.

export const RESPONSES_VISIBILITY_VALUES = ["ORG_MEMBERS", "ADMINS", "SELECTED"] as const;
export type ResponsesVisibility = (typeof RESPONSES_VISIBILITY_VALUES)[number];

export const FORM_RESPONSES_ADMIN_ROLES: ReadonlySet<string> = new Set(["owner", "moderador", "admin"]);

export type ResponsesVisibilityRule = {
  visibility: ResponsesVisibility;
  viewerUserIds: readonly string[];
  formCreatorId: string;
};

export type ResponsesViewer = {
  userId: string;
  memberRole: string | null;
};

export function isRestrictedVisibility(visibility: ResponsesVisibility): boolean {
  return visibility !== "ORG_MEMBERS";
}

/** true = vê todas as fichas; false = só as que ele mesmo criou (RF-4, RF-5). */
export function canViewAllFormResponses(rule: ResponsesVisibilityRule, viewer: ResponsesViewer): boolean {
  if (!isRestrictedVisibility(rule.visibility)) return true;
  if (viewer.memberRole && FORM_RESPONSES_ADMIN_ROLES.has(viewer.memberRole)) return true;
  if (rule.formCreatorId === viewer.userId) return true;
  if (rule.visibility === "SELECTED") return rule.viewerUserIds.includes(viewer.userId);
  return false;
}

/** Quem pode mudar a opção: quem criou o formulário, Master, Moderador ou administrador (RF-6). */
export function canManageResponsesVisibility(formCreatorId: string, viewer: ResponsesViewer): boolean {
  return formCreatorId === viewer.userId || (!!viewer.memberRole && FORM_RESPONSES_ADMIN_ROLES.has(viewer.memberRole));
}

export const RESPONSES_VISIBILITY_OPTIONS: ReadonlyArray<{ value: ResponsesVisibility; label: string; hint: string }> = [
  { value: "ORG_MEMBERS", label: "Todos da empresa", hint: "Qualquer pessoa da empresa vê as fichas. É o padrão." },
  { value: "ADMINS", label: "Só administradores", hint: "Quem criou o formulário, o dono e os administradores. Os outros veem só as fichas que cadastraram." },
  { value: "SELECTED", label: "Pessoas escolhidas", hint: "Além dos administradores, as pessoas que você escolher. Os outros veem só as fichas que cadastraram." },
];
