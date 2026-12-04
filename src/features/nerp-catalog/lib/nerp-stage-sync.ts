// Etapa do card no Órbita → etapa de entrega da venda no NERP (TV da loja).
// Só dados — seguro no client e testável sem banco.
import { CATALOG_STAGE_KEYS, type CatalogStageKey } from "./catalog-stages";

export const CATALOG_ORDER_STAGE_EVENT = "nerp/catalog-order.stage-changed";

export type NerpFulfillmentStage = "SEPARATED" | "READY_FOR_PICKUP" | "ON_ROUTE" | "DELIVERED";

export type CatalogOrderStageEvent = {
  orderId: string;
  organizationId: string;
  stage: NerpFulfillmentStage;
  /** Hora da troca de coluna: o NERP ignora etapa mais velha que a que já tem. */
  at: string;
};

/** Só as etapas depois do pagamento vão para o NERP; antes disso quem fala é o `updateStatus`. */
export function toNerpFulfillmentStage(stageKey: CatalogStageKey, isPickup: boolean): NerpFulfillmentStage | null {
  if (stageKey === CATALOG_STAGE_KEYS.separated) return isPickup ? "READY_FOR_PICKUP" : "SEPARATED";
  if (stageKey === CATALOG_STAGE_KEYS.onRoute) return "ON_ROUTE";
  if (stageKey === CATALOG_STAGE_KEYS.delivered) return "DELIVERED";
  return null;
}
