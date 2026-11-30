import "server-only";
import { createAnthropic } from "@ai-sdk/anthropic";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createOpenAI } from "@ai-sdk/openai";
import { buildLanguageModel, type AiProviderId } from "@/features/ia/lib/router/providers";
import { pickPlatformModel } from "@/features/ia/lib/router/pick-platform-model";
import type { AiProvider } from "@/generated/prisma/client";
import type { LanguageModel } from "ai";

export interface AiModelConfig {
  provider: AiProvider | null;
  modelId: string | null;
  apiKey: string | null;
}

const DEFAULT_OPENAI_MODEL = "gpt-4.1-mini";
const DEFAULT_ANTHROPIC_MODEL = "claude-sonnet-4-5";
const DEFAULT_GOOGLE_MODEL = "gemini-2.5-flash";

/**
 * Modelo do atendimento. Com chave própria no tracking (`cfg`), usa a IA escolhida pelo cliente;
 * sem ela, usa a IA da plataforma na ordem do Admin (spec 0154), no nível do modelo padrão.
 */
export async function resolveModel(cfg: AiModelConfig | null): Promise<{
  model: LanguageModel;
  usingCustom: boolean;
  provider: AiProvider | "NASA_DEFAULT";
  modelId: string;
  /** IA que respondeu na chave da plataforma; nulo com chave própria. */
  platformProvider: AiProviderId | null;
}> {
  if (!cfg?.provider || !cfg.apiKey) {
    const platformChoice = await pickPlatformModel({
      provider: "openai",
      modelId: process.env.ASTRO_DEFAULT_MODEL ?? DEFAULT_OPENAI_MODEL,
      requires: { tools: true },
    });
    if (!platformChoice) {
      throw new Error("Nenhuma IA da plataforma com chave — configure em Admin → IA da plataforma.");
    }
    return {
      model: buildLanguageModel(platformChoice.provider, platformChoice.apiKey, platformChoice.modelId),
      usingCustom: false,
      provider: "NASA_DEFAULT",
      modelId: platformChoice.modelId,
      platformProvider: platformChoice.provider,
    };
  }

  switch (cfg.provider) {
    case "OPENAI": {
      const modelId = cfg.modelId ?? DEFAULT_OPENAI_MODEL;
      return {
        model: createOpenAI({ apiKey: cfg.apiKey })(modelId),
        usingCustom: true,
        provider: "OPENAI",
        modelId,
        platformProvider: null,
      };
    }
    case "ANTHROPIC": {
      const modelId = cfg.modelId ?? DEFAULT_ANTHROPIC_MODEL;
      return {
        model: createAnthropic({ apiKey: cfg.apiKey })(modelId),
        usingCustom: true,
        provider: "ANTHROPIC",
        modelId,
        platformProvider: null,
      };
    }
    case "GOOGLE": {
      const modelId = cfg.modelId ?? DEFAULT_GOOGLE_MODEL;
      return {
        model: createGoogleGenerativeAI({ apiKey: cfg.apiKey })(modelId),
        usingCustom: true,
        provider: "GOOGLE",
        modelId,
        platformProvider: null,
      };
    }
  }
}
