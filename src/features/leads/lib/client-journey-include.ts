// Pedaço de consulta que diz se o lead tem acompanhamento ativo (spec 0193): card não arquivado num quadro de jornada.
// Um item basta; serve para mostrar o atalho só para quem tem acompanhamento, sem consulta extra por conversa.
export const ACTIVE_CLIENT_JOURNEY_INCLUDE = {
  where: { isArchived: false, workspace: { isClientJourney: true, isArchived: false } },
  // A mais recente: a mesma que o painel abre.
  orderBy: { createdAt: "desc" },
  // Itens do checklist (poucos por card) para mostrar o progresso "2/12" no atalho.
  select: { id: true, subActions: { select: { isDone: true } } },
  take: 1,
} as const;

export function journeyProgress(actions?: { subActions?: { isDone: boolean }[] }[]) {
  const items = actions?.[0]?.subActions ?? [];
  return { done: items.filter((item) => item.isDone).length, total: items.length };
}

export const CLIENT_PANEL_TAB = "client-panel";

/** Parâmetro da URL que diz qual jornada abrir, quando o cliente está em mais de uma. */
export const CLIENT_JOURNEY_PARAM = "journey";

export const clientPanelHref = (leadId: string, workspaceId?: string | null) =>
  `/contatos/${leadId}?tab=${CLIENT_PANEL_TAB}${workspaceId ? `&${CLIENT_JOURNEY_PARAM}=${workspaceId}` : ""}`;

export const journeyBoardHref = (workspaceId: string) => `/acompanhamento/${workspaceId}`;
export const journeyConfigHref = (workspaceId: string) => `/acompanhamento/${workspaceId}/configurar`;
