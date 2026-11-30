import "server-only";

import type { LanguageModel } from "ai";
import prisma from "@/lib/prisma";
import { readIntegrationApiKey } from "@/features/integrations/lib/integration-api-key";
import { buildLanguageModel } from "@/features/ia/lib/router/providers";
import { getPlatformAiSettings, isPlatformProviderUnavailable } from "@/features/ia/lib/router/platform-ai-settings";

/**
 * Escolhe o modelo que lê boleto e nota fiscal (spec 0014, D-5).
 *
 * A chave vem do que a organização cadastrou em /integrations (cards OpenAI,
 * Gemini e Anthropic) e, se não houver, da chave da plataforma (painel do Admin
 * ou variável de ambiente, spec 0154). Sem ordem salva no Admin, a preferência é por custo: para extrair doze campos de um documento
 * padronizado, o tier barato resolve, e o resultado é conferível — a linha
 * digitável recalcula valor e vencimento, e o dígito verificador do CNPJ
 * denuncia leitura errada. É isso que torna seguro usar modelo barato aqui.
 *
 * Custo aproximado por mil leituras, com 2500 tokens de entrada e 400 de
 * saída por documento (setembro de 2026):
 *   gpt-4o-mini            US$ 0,62
 *   gemini-2.5-flash-lite  US$ 0,41
 *   claude-haiku-4-5       US$ 4,50
 *
 * Override por env:
 *   ASTRO_FINANCE_EXTRACT_PROVIDER = openai | google | anthropic
 *   ASTRO_FINANCE_EXTRACT_MODEL    = id do modelo
 */

export type ExtractionProvider = "openai" | "google" | "anthropic";

/** Ordem de tentativa: o primeiro com chave é o principal, o resto é fallback. */
const PROVIDER_PREFERENCE: ExtractionProvider[] = ["openai", "google", "anthropic"];

const DEFAULT_MODEL_BY_PROVIDER: Record<ExtractionProvider, string> = {
  openai: "gpt-4o-mini",
  google: "gemini-2.5-flash-lite",
  anthropic: "claude-haiku-4-5",
};

const INTEGRATION_PLATFORM_BY_PROVIDER = {
  openai: "OPENAI",
  google: "GEMINI",
  anthropic: "ANTHROPIC",
} as const;

export interface ResolvedExtractionModel {
  model: LanguageModel;
  provider: ExtractionProvider;
  modelId: string;
  /** De onde veio a chave — aparece no aviso quando nada está configurado. */
  keySource: "integration" | "env";
}

function parseProviderOverride(): ExtractionProvider | null {
  const raw = process.env.ASTRO_FINANCE_EXTRACT_PROVIDER?.toLowerCase().trim();
  if (raw === "openai" || raw === "google" || raw === "anthropic") return raw;
  return null;
}

/**
 * Chaves de IA que a organização cadastrou em /integrations, por provedor.
 * Uma consulta só — a extração pode tentar mais de um provedor na mesma leitura.
 */
async function loadOrganizationKeys(
  organizationId: string,
): Promise<Partial<Record<ExtractionProvider, string>>> {
  const integrations = await prisma.platformIntegration.findMany({
    where: {
      organizationId,
      isActive: true,
      platform: { in: ["OPENAI", "GEMINI", "ANTHROPIC"] },
    },
    select: { platform: true, config: true },
  });

  const keys: Partial<Record<ExtractionProvider, string>> = {};
  for (const integration of integrations) {
    const apiKey = readIntegrationApiKey(integration.config as Record<string, unknown> | null);
    if (typeof apiKey !== "string" || apiKey.length === 0) continue;
    if (integration.platform === "OPENAI") keys.openai = apiKey;
    if (integration.platform === "GEMINI") keys.google = apiKey;
    if (integration.platform === "ANTHROPIC") keys.anthropic = apiKey;
  }
  return keys;
}

/**
 * Devolve os modelos a tentar, em ordem. O primeiro é o principal; os demais
 * só entram se o anterior falhar (indisponibilidade, limite de taxa). Lista
 * vazia significa que nenhuma chave foi configurada.
 */
export async function resolveExtractionModels(
  organizationId: string,
  modelIdByProvider: Partial<Record<ExtractionProvider, string>> = {},
): Promise<ResolvedExtractionModel[]> {
  const [organizationKeys, platformSettings] = await Promise.all([loadOrganizationKeys(organizationId), getPlatformAiSettings()]);
  const override = parseProviderOverride();
  const modelOverride = process.env.ASTRO_FINANCE_EXTRACT_MODEL?.trim() || null;

  const baseOrder = platformSettings.isOrderConfigured
    ? [...platformSettings.providerOrder, ...PROVIDER_PREFERENCE.filter((provider) => !platformSettings.providerOrder.includes(provider))]
    : PROVIDER_PREFERENCE;
  const order = override ? [override, ...baseOrder.filter((provider) => provider !== override)] : baseOrder;

  const resolved: ResolvedExtractionModel[] = [];
  for (const provider of order) {
    const integrationKey = organizationKeys[provider];
    const canUsePlatformKey = platformSettings.providerOrder.includes(provider) && !isPlatformProviderUnavailable(provider);
    const apiKey = integrationKey ?? (canUsePlatformKey ? platformSettings.keys[provider]?.apiKey : undefined);
    if (!apiKey) continue;

    // O override de modelo vale só para o provedor principal: um id da OpenAI
    // não faz sentido no Gemini, então os fallbacks usam o default de cada um.
    const isPrimary = resolved.length === 0;
    const modelId =
      modelOverride && isPrimary ? modelOverride : (modelIdByProvider[provider] ?? DEFAULT_MODEL_BY_PROVIDER[provider]);

    resolved.push({
      model: buildLanguageModel(provider, apiKey, modelId, { organizationId: integrationKey ? organizationId : null }),
      provider,
      modelId,
      keySource: integrationKey ? "integration" : "env",
    });
  }

  return resolved;
}

/** Mensagem única quando nenhuma chave existe — usada pela tool e pela UI. */
export const NO_EXTRACTION_KEY_MESSAGE =
  "Nenhuma chave de IA configurada pra ler documentos. Cadastre uma em Integrações (OpenAI, Gemini ou Anthropic) — a leitura usa a mais barata disponível.";
