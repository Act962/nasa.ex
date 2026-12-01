import "server-only";

import prisma from "@/lib/prisma";
import { decryptSecret, encryptSecret, hasSecretKey } from "@/lib/crypto";
import { isProviderExhausted } from "@/features/ai-credits/lib/provider-exhaustion";
import { AI_PROVIDER_IDS, envKeyFor, type AiProviderId } from "./providers";
import { isCircuitOpen } from "./circuit-breaker";

/**
 * Ordem das IAs e chaves da plataforma, definidas pelo Admin (spec 0154).
 *
 * Sem nada salvo vale o de sempre: ordem do catálogo e chaves das variáveis de ambiente (RNF-3).
 * Cache de 30 s no processo: a troca no painel chega à outra instância em até 30 s (CB-6).
 */

const CACHE_TTL_MS = 30_000;

export type PlatformKeyOrigin = "panel" | "env";

export interface PlatformAiKey {
  apiKey: string;
  origin: PlatformKeyOrigin;
}

export interface PlatformAiSettings {
  /** IAs ligadas, na ordem de prioridade. Nunca vazia. */
  providerOrder: AiProviderId[];
  /** `true` quando o admin salvou uma ordem; `false` = ordem padrão do catálogo. */
  isOrderConfigured: boolean;
  keys: Partial<Record<AiProviderId, PlatformAiKey>>;
}

const CIPHER_COLUMN = {
  openai: "openaiApiKeyCipher",
  anthropic: "anthropicApiKeyCipher",
  google: "googleApiKeyCipher",
} as const satisfies Record<AiProviderId, string>;

let cachedSettings: { value: PlatformAiSettings; expiresAt: number } | null = null;
let inFlightLoad: Promise<PlatformAiSettings> | null = null;

export function isAiProviderId(value: string): value is AiProviderId {
  return (AI_PROVIDER_IDS as readonly string[]).includes(value);
}

function additionalDataFor(provider: AiProviderId): string {
  return `platform:${provider}`;
}

export function encryptPlatformKey(provider: AiProviderId, apiKey: string): string {
  return encryptSecret(apiKey, { keyName: "AI_SECRETS_KEY", additionalData: additionalDataFor(provider) });
}

function decryptPlatformKey(provider: AiProviderId, cipherText: string): string | null {
  try {
    return decryptSecret(cipherText, { keyName: "AI_SECRETS_KEY", additionalData: additionalDataFor(provider) });
  } catch (decryptError) {
    // CB-2: chave do painel ilegível (AI_SECRETS_KEY trocada) não derruba a IA: vale a do ambiente.
    console.warn(`[ia/platform-settings] chave ${provider} do painel não decifra; usando a variável de ambiente.`, decryptError instanceof Error ? decryptError.message : decryptError);
    return null;
  }
}

function envOnlySettings(): PlatformAiSettings {
  return { providerOrder: [...AI_PROVIDER_IDS], isOrderConfigured: false, keys: envKeys() };
}

function envKeys(): Partial<Record<AiProviderId, PlatformAiKey>> {
  const keys: Partial<Record<AiProviderId, PlatformAiKey>> = {};
  for (const provider of AI_PROVIDER_IDS) {
    const apiKey = envKeyFor(provider);
    if (apiKey) keys[provider] = { apiKey, origin: "env" };
  }
  return keys;
}

async function loadPlatformAiSettings(): Promise<PlatformAiSettings> {
  try {
    const row = await prisma.routerPaymentSettings.findFirst({
      select: { aiProviderOrder: true, openaiApiKeyCipher: true, anthropicApiKeyCipher: true, googleApiKeyCipher: true },
    });
    const savedOrder = (row?.aiProviderOrder ?? []).filter(isAiProviderId);
    const keys = envKeys();
    for (const provider of AI_PROVIDER_IDS) {
      const cipherText = row?.[CIPHER_COLUMN[provider]];
      const panelKey = cipherText && hasSecretKey("AI_SECRETS_KEY") ? decryptPlatformKey(provider, cipherText) : null;
      if (panelKey) keys[provider] = { apiKey: panelKey, origin: "panel" };
    }
    return {
      providerOrder: savedOrder.length > 0 ? [...new Set(savedOrder)] : [...AI_PROVIDER_IDS],
      isOrderConfigured: savedOrder.length > 0,
      keys,
    };
  } catch (readError) {
    // RNF-2: sem a configuração (ex.: migração não aplicada), vale o comportamento antigo.
    console.warn("[ia/platform-settings] configuração da IA da plataforma indisponível; usando as variáveis de ambiente.", readError instanceof Error ? readError.message : readError);
    return envOnlySettings();
  }
}

export async function getPlatformAiSettings(): Promise<PlatformAiSettings> {
  if (cachedSettings && Date.now() < cachedSettings.expiresAt) return cachedSettings.value;
  inFlightLoad ??= loadPlatformAiSettings()
    .then((value) => {
      cachedSettings = { value, expiresAt: Date.now() + CACHE_TTL_MS };
      return value;
    })
    .finally(() => {
      inFlightLoad = null;
    });
  return inFlightLoad;
}

/** Só a instância que salvou vê na hora; as outras em até 30 s. */
export function invalidatePlatformAiSettings(): void {
  cachedSettings = null;
}

/** Chave da plataforma de uma IA: a do painel, senão a da variável de ambiente (RF-4). */
export async function platformKeyFor(provider: AiProviderId): Promise<string | null> {
  return (await getPlatformAiSettings()).keys[provider]?.apiKey ?? null;
}

/** IA ligada na ordem do Admin e com chave: pode usar a chave da plataforma em texto e visão. */
export async function enabledPlatformKeyFor(provider: AiProviderId): Promise<string | null> {
  const settings = await getPlatformAiSettings();
  if (!settings.providerOrder.includes(provider)) return null;
  return settings.keys[provider]?.apiKey ?? null;
}

/** Pular a IA na chave da plataforma: crédito esgotado ou circuit breaker aberto. */
export function isPlatformProviderUnavailable(provider: AiProviderId): boolean {
  return isProviderExhausted({ organizationId: null, provider }) || isCircuitOpen({ organizationId: null, provider });
}

export const PLATFORM_KEY_CIPHER_COLUMN = CIPHER_COLUMN;
