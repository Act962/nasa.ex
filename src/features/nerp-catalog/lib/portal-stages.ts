// Etapas que o portal do cliente mostra. Só dados — seguro no client.
import { CATALOG_STAGES, CATALOG_STAGE_KEYS, type CatalogStage, type CatalogStageKey } from "./catalog-stages";

/** Retirada pula "Em rota"; a etapa atual é a posição dela na lista que sobrou. */
export function portalStages(stageKey: CatalogStageKey, isPickup: boolean): { stages: CatalogStage[]; currentIndex: number } {
  const stages = isPickup ? CATALOG_STAGES.filter((stage) => stage.key !== CATALOG_STAGE_KEYS.onRoute) : CATALOG_STAGES;
  // Card de retirada parado em "Em rota" (arrastado por engano) conta como separado.
  const effectiveKey = isPickup && stageKey === CATALOG_STAGE_KEYS.onRoute ? CATALOG_STAGE_KEYS.separated : stageKey;
  return { stages, currentIndex: stages.findIndex((stage) => stage.key === effectiveKey) };
}
