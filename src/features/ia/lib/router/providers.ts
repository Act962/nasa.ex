import "server-only";

import { createAnthropic } from "@ai-sdk/anthropic";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createOpenAI } from "@ai-sdk/openai";
import { wrapLanguageModel, type LanguageModel, type LanguageModelMiddleware } from "ai";

import prisma from "@/lib/prisma";
import { readIntegrationApiKey } from "@/features/integrations/lib/integration-api-key";
import { recordAiFailure, recordAiSuccess, type BreakerScope } from "./circuit-breaker";

/**
 * Registro de provedores de IA.
 *
 * Generaliza o que `resolve-extraction-model.ts` já fazia bem para o financeiro:
 * chave da organização antes da nossa, e lista ordenada em vez de um modelo só.
 */

export type AiProviderId = "openai" | "google" | "anthropic";

export const AI_PROVIDER_IDS: readonly AiProviderId[] = [
  "openai",
  "google",
  "anthropic",
];

const INTEGRATION_PLATFORM: Record<AiProviderId, string> = {
  openai: "OPENAI",
  google: "GEMINI",
  anthropic: "ANTHROPIC",
};

const ENV_KEYS: Record<AiProviderId, string[]> = {
  openai: ["OPENAI_API_KEY"],
  google: ["GOOGLE_GENERATIVE_AI_API_KEY", "GEMINI_API_KEY"],
  anthropic: ["ANTHROPIC_API_KEY"],
};

export type KeySource = "organization" | "env";

export interface ProviderKey {
  apiKey: string;
  source: KeySource;
}

/**
 * Barra o erro de digitação mais comum: colar a linha inteira do `.env`
 * ("OPENAI_API_KEY=sk-...") no campo de chave. Não valida o segredo — só
 * descarta o que claramente não é uma chave.
 */
function looksLikeApiKey(value: string): boolean {
  if (/\s/.test(value)) return false;
  if (value.includes("=")) return false;
  return true;
}

export function envKeyFor(provider: AiProviderId): string | null {
  for (const name of ENV_KEYS[provider]) {
    const value = process.env[name];
    if (value) return value;
  }
  return null;
}

function buildRawLanguageModel(provider: AiProviderId, apiKey: string, modelId: string) {
  switch (provider) {
    case "openai":
      return createOpenAI({ apiKey })(modelId);
    case "google":
      return createGoogleGenerativeAI({ apiKey })(modelId);
    case "anthropic":
      return createAnthropic({ apiKey })(modelId);
  }
}

/** Sucesso e falha de toda chamada alimentam o circuit breaker, sem código em cada função (spec 0154, D-5). */
function circuitBreakerMiddleware(scope: BreakerScope): LanguageModelMiddleware {
  return {
    specificationVersion: "v3",
    wrapGenerate: async ({ doGenerate }) => {
      try {
        const result = await doGenerate();
        recordAiSuccess(scope);
        return result;
      } catch (generateError) {
        recordAiFailure(scope, generateError);
        throw generateError;
      }
    },
    wrapStream: async ({ doStream }) => {
      let streamResult: Awaited<ReturnType<typeof doStream>>;
      try {
        streamResult = await doStream();
      } catch (streamError) {
        recordAiFailure(scope, streamError);
        throw streamError;
      }
      const observedStream = streamResult.stream.pipeThrough(
        new TransformStream({
          transform(chunk, controller) {
            if (chunk.type === "error") recordAiFailure(scope, chunk.error);
            if (chunk.type === "finish") recordAiSuccess(scope);
            controller.enqueue(chunk);
          },
        }),
      );
      return { ...streamResult, stream: observedStream };
    },
  };
}

export function buildLanguageModel(
  provider: AiProviderId,
  apiKey: string,
  modelId: string,
  breakerScope: { organizationId: string | null } = { organizationId: null },
): LanguageModel {
  return wrapLanguageModel({
    model: buildRawLanguageModel(provider, apiKey, modelId),
    middleware: circuitBreakerMiddleware({ organizationId: breakerScope.organizationId, provider }),
  });
}

/**
 * Chaves cadastradas pela organização em /integrations. Uma consulta só — o
 * roteador pode tentar mais de um provedor na mesma requisição.
 *
 * Quando a chave é da organização, quem paga o provedor é ela: o registro de
 * custo marca isso e o custo para nós fica zero.
 */
export async function loadOrganizationKeys(
  organizationId: string,
): Promise<Partial<Record<AiProviderId, ProviderKey>>> {
  const integrations = await prisma.platformIntegration.findMany({
    where: {
      organizationId,
      isActive: true,
      platform: { in: Object.values(INTEGRATION_PLATFORM) as never },
    },
    select: { platform: true, config: true },
  });

  const keys: Partial<Record<AiProviderId, ProviderKey>> = {};
  for (const integration of integrations) {
    const apiKey = readIntegrationApiKey(integration.config as Record<string, unknown> | null);
    if (typeof apiKey !== "string" || apiKey.length === 0) continue;
    if (!looksLikeApiKey(apiKey)) {
      // Chave malformada da organização não pode derrubar a IA dela inteira:
      // ignorar aqui faz cair na chave da plataforma, que funciona. Visto em
      // produção — alguém colou a linha inteira do .env no campo.
      console.warn(
        `[ia/router] chave de ${integration.platform} da organização ` +
          `${organizationId} parece malformada — usando a chave da plataforma.`,
      );
      continue;
    }

    const provider = AI_PROVIDER_IDS.find(
      (candidate) => INTEGRATION_PLATFORM[candidate] === integration.platform,
    );
    if (provider) keys[provider] = { apiKey, source: "organization" };
  }
  return keys;
}
