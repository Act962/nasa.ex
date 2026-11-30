import "server-only";

import { MODEL_CATALOG, satisfies, type AstroTier, type CapabilityRequirements } from "./model-catalog";
import type { LanguageModel } from "ai";

import { AI_PROVIDER_IDS, buildLanguageModel, type AiProviderId } from "./providers";
import { getPlatformAiSettings, isPlatformProviderUnavailable } from "./platform-ai-settings";

/**
 * Escolhe IA e modelo na chave da plataforma a partir do que o código sempre usou (spec 0154, RF-6 e D-3).
 *
 * O provedor e o modelo do ponto de chamada viram um nível (rápido, esperto, profundo). A IA sai da
 * ordem do Admin; se for a mesma do código, o modelo do código é mantido.
 */

export interface PlatformModelChoice {
  provider: AiProviderId;
  modelId: string;
  apiKey: string;
}

const FAST_HINTS = ["nano", "lite"];
const SMART_HINTS = ["mini", "flash", "haiku"];

/** Nível do modelo pedido: catálogo primeiro (nível "esperto" quando aparece em mais de um), senão pelo nome. */
export function tierForModelId(modelId: string): AstroTier {
  const catalogTiers = MODEL_CATALOG.filter((model) => model.id === modelId).map((model) => model.tier);
  if (catalogTiers.length === 1) return catalogTiers[0];
  if (catalogTiers.includes("SMART")) return "SMART";
  const normalizedId = modelId.toLowerCase();
  if (FAST_HINTS.some((hint) => normalizedId.includes(hint))) return "FAST";
  if (SMART_HINTS.some((hint) => normalizedId.includes(hint))) return "SMART";
  return "DEEP";
}

function catalogModelFor(provider: AiProviderId, tier: AstroTier, requires?: CapabilityRequirements): string | null {
  const sameProvider = MODEL_CATALOG.filter((model) => model.provider === provider && satisfies(model, requires));
  return (sameProvider.find((model) => model.tier === tier) ?? sameProvider[0])?.id ?? null;
}

export async function pickPlatformModel(input: {
  provider: AiProviderId;
  modelId: string;
  requires?: CapabilityRequirements;
  /** IAs que acabaram de falhar nesta chamada e não devem ser repetidas como reserva. */
  excludeProviders?: AiProviderId[];
}): Promise<PlatformModelChoice | null> {
  const settings = await getPlatformAiSettings();
  // Sem ordem salva: a IA do código primeiro (comportamento de antes), depois as outras como reserva.
  const excludedProviders = new Set(input.excludeProviders ?? []);
  const providerOrder = (
    settings.isOrderConfigured
      ? settings.providerOrder
      : [input.provider, ...AI_PROVIDER_IDS.filter((provider) => provider !== input.provider)]
  ).filter((provider) => !excludedProviders.has(provider));
  const tier = tierForModelId(input.modelId);

  const choose = (shouldSkipUnavailable: boolean): PlatformModelChoice | null => {
    for (const provider of providerOrder) {
      const apiKey = settings.keys[provider]?.apiKey;
      if (!apiKey) continue;
      if (shouldSkipUnavailable && isPlatformProviderUnavailable(provider)) continue;
      const modelId = provider === input.provider ? input.modelId : catalogModelFor(provider, tier, input.requires);
      if (modelId) return { provider, modelId, apiKey };
    }
    return null;
  };

  // CB-3: todas indisponíveis, tenta mesmo assim na ordem.
  return choose(true) ?? choose(false);
}

export class NoPlatformAiKeyError extends Error {
  constructor() {
    super("Nenhuma IA da plataforma com chave. Configure em Admin → Créditos de IA → IA da plataforma.");
    this.name = "NoPlatformAiKeyError";
  }
}

/** Modelo pronto na chave da plataforma, para funções sem empresa no contexto (ou que não usam chave dela). */
export async function resolvePlatformLanguageModel(input: Parameters<typeof pickPlatformModel>[0]): Promise<{
  model: LanguageModel;
  provider: AiProviderId;
  modelId: string;
}> {
  const choice = await pickPlatformModel(input);
  if (!choice) throw new NoPlatformAiKeyError();
  return { model: buildLanguageModel(choice.provider, choice.apiKey, choice.modelId), provider: choice.provider, modelId: choice.modelId };
}
