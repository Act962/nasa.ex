// Valores do seletor de funil para as visões de vários funis (spec 0160). Ficam no mesmo lugar
// do id do funil (estado, URL, último usado) para a lista e o tempo real seguirem um caminho só.
export const ALL_ORGANIZATIONS_TRACKING_ID = "all-organizations";
export const ALL_TRACKINGS_TRACKING_ID = "all-trackings";

export function isAllOrganizationsSelection(trackingId: string | null | undefined): boolean {
  return trackingId === ALL_ORGANIZATIONS_TRACKING_ID;
}

export function isAllTrackingsSelection(trackingId: string | null | undefined): boolean {
  return trackingId === ALL_TRACKINGS_TRACKING_ID;
}

/** "Todas as empresas" ou "Todos os funis": a lista junta mais de um funil. */
export function isMultiTrackingSelection(trackingId: string | null | undefined): boolean {
  return isAllOrganizationsSelection(trackingId) || isAllTrackingsSelection(trackingId);
}

/**
 * Entrada da lista e dos contadores: o funil escolhido ou uma das visões de vários funis.
 * `excludedOrganizationIds`: empresas desmarcadas em "Todas as empresas" (spec 0160, RF-1c).
 */
export function toChatListScope(
  trackingId: string,
  excludedOrganizationIds: string[] = [],
): {
  trackingId?: string;
  allOrganizations?: boolean;
  allTrackings?: boolean;
  excludedOrganizationIds?: string[];
} {
  if (isAllOrganizationsSelection(trackingId)) {
    return excludedOrganizationIds.length
      ? { allOrganizations: true, excludedOrganizationIds }
      : { allOrganizations: true };
  }
  if (isAllTrackingsSelection(trackingId)) return { allTrackings: true };
  return { trackingId };
}

/** Funil para os componentes que só fazem sentido com um funil (etapas, tags, responsável). */
export function toSingleTrackingId(trackingId: string | null | undefined): string | null {
  return !trackingId || isMultiTrackingSelection(trackingId) ? null : trackingId;
}
