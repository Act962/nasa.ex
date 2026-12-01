import "server-only";

import prisma from "@/lib/prisma";
import { hasSecretKey, last4 } from "@/lib/crypto";
import { AI_PROVIDER_IDS, envKeyFor, type AiProviderId } from "@/features/ia/lib/router/providers";
import { getCircuitSnapshot, resetCircuit, type BreakerSnapshot } from "@/features/ia/lib/router/circuit-breaker";
import {
  PLATFORM_KEY_CIPHER_COLUMN,
  encryptPlatformKey,
  getPlatformAiSettings,
  invalidatePlatformAiSettings,
} from "@/features/ia/lib/router/platform-ai-settings";

/** Painel "IA da plataforma" do Admin: ordem, chaves e circuit breaker (spec 0154, RF-1 a RF-3 e RF-10). */

export const PLATFORM_AI_PROVIDER_LABELS: Record<AiProviderId, string> = {
  openai: "OpenAI",
  anthropic: "Anthropic (Claude)",
  google: "Google (Gemini)",
};

export interface PlatformAiProviderRow {
  provider: AiProviderId;
  label: string;
  isEnabled: boolean;
  keyOrigin: "panel" | "env" | "none";
  keyLast4: string | null;
  /** Há chave salva no painel (pode estar ilegível, CB-2). */
  hasPanelKey: boolean;
  breaker: BreakerSnapshot;
}

export interface PlatformAiAdminView {
  providers: PlatformAiProviderRow[];
  isOrderConfigured: boolean;
  canStoreKeys: boolean;
}

export type PlatformKeyUpdate = { provider: AiProviderId; action: "set"; apiKey: string } | { provider: AiProviderId; action: "clear" };

export class PlatformAiSettingsError extends Error {}

export async function getPlatformAiAdminView(): Promise<PlatformAiAdminView> {
  const [settings, row] = await Promise.all([
    getPlatformAiSettings(),
    prisma.routerPaymentSettings
      .findFirst({ select: { openaiApiKeyCipher: true, anthropicApiKeyCipher: true, googleApiKeyCipher: true } })
      .catch(() => null),
  ]);
  const disabledProviders = AI_PROVIDER_IDS.filter((provider) => !settings.providerOrder.includes(provider));
  const displayOrder = [...settings.providerOrder, ...disabledProviders];

  return {
    isOrderConfigured: settings.isOrderConfigured,
    canStoreKeys: hasSecretKey("AI_SECRETS_KEY"),
    providers: displayOrder.map((provider) => {
      const key = settings.keys[provider];
      return {
        provider,
        label: PLATFORM_AI_PROVIDER_LABELS[provider],
        isEnabled: settings.providerOrder.includes(provider),
        keyOrigin: key?.origin ?? "none",
        keyLast4: key ? last4(key.apiKey) : null,
        hasPanelKey: Boolean(row?.[PLATFORM_KEY_CIPHER_COLUMN[provider]]),
        breaker: getCircuitSnapshot({ organizationId: null, provider }),
      };
    }),
  };
}

/** Mesma trava do cadastro da empresa: colar a linha inteira do `.env` não é chave. */
function looksLikeApiKey(value: string): boolean {
  return value.length >= 20 && !/\s/.test(value) && !value.includes("=");
}

export async function savePlatformAiSettings(params: {
  providerOrder: AiProviderId[];
  keyUpdates: PlatformKeyUpdate[];
  updatedById: string;
}): Promise<void> {
  const providerOrder = [...new Set(params.providerOrder)];
  if (providerOrder.length === 0) throw new PlatformAiSettingsError("Deixe pelo menos uma IA ligada.");

  const cipherData: Partial<Record<(typeof PLATFORM_KEY_CIPHER_COLUMN)[AiProviderId], string | null>> = {};
  const providersWithNewKey = new Set<AiProviderId>();
  const providersWithClearedKey = new Set<AiProviderId>();
  for (const update of params.keyUpdates) {
    const column = PLATFORM_KEY_CIPHER_COLUMN[update.provider];
    if (update.action === "clear") {
      cipherData[column] = null;
      providersWithClearedKey.add(update.provider);
      continue;
    }
    const apiKey = update.apiKey.trim();
    if (!hasSecretKey("AI_SECRETS_KEY")) {
      throw new PlatformAiSettingsError("O servidor está sem AI_SECRETS_KEY: não dá para guardar chave pelo painel. A variável de ambiente continua valendo.");
    }
    if (!looksLikeApiKey(apiKey)) {
      throw new PlatformAiSettingsError(`A chave da ${PLATFORM_AI_PROVIDER_LABELS[update.provider]} não parece uma chave de API. Cole só a chave, sem o nome da variável.`);
    }
    cipherData[column] = encryptPlatformKey(update.provider, apiKey);
    providersWithNewKey.add(update.provider);
  }

  // IA ligada sem chave nenhuma seria pulada em silêncio: melhor avisar na hora de salvar.
  const currentSettings = await getPlatformAiSettings();
  for (const provider of providerOrder) {
    const hasPanelKeyAfterSave = providersWithNewKey.has(provider) || (!providersWithClearedKey.has(provider) && currentSettings.keys[provider]?.origin === "panel");
    if (!hasPanelKeyAfterSave && !envKeyFor(provider)) {
      throw new PlatformAiSettingsError(`A ${PLATFORM_AI_PROVIDER_LABELS[provider]} está ligada mas não tem chave. Informe a chave ou desligue.`);
    }
  }

  const data = { aiProviderOrder: providerOrder, ...cipherData, updatedById: params.updatedById };
  // Linha única de configuração; o id não é garantido "default" em bases antigas.
  const existing = await prisma.routerPaymentSettings.findFirst({ select: { id: true } });
  if (existing) {
    await prisma.routerPaymentSettings.update({ where: { id: existing.id }, data });
  } else {
    await prisma.routerPaymentSettings.create({ data: { id: "default", ...data } });
  }
  invalidatePlatformAiSettings();
  // Chave nova: a IA volta a ser tentada na hora.
  for (const provider of providersWithNewKey) resetCircuit({ organizationId: null, provider });
}

export function resetPlatformCircuit(provider: AiProviderId): void {
  resetCircuit({ organizationId: null, provider });
}
