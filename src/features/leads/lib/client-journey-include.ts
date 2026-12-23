// Pedaço de consulta que diz se o lead tem acompanhamento ativo (spec 0193): card não arquivado num quadro de jornada.
// Um item basta; serve para mostrar o atalho só para quem tem acompanhamento, sem consulta extra por conversa.
export const ACTIVE_CLIENT_JOURNEY_INCLUDE = {
  where: { isArchived: false, workspace: { journeyForTrackings: { some: {} } } },
  select: { id: true },
  take: 1,
} as const;

export const CLIENT_PANEL_TAB = "client-panel";

export const clientPanelHref = (leadId: string) => `/contatos/${leadId}?tab=${CLIENT_PANEL_TAB}`;
