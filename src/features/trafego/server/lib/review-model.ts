import "server-only";

import { createAnthropic } from "@ai-sdk/anthropic";
import { createOpenAI } from "@ai-sdk/openai";
import type { LanguageModel } from "ai";
import prisma from "@/lib/prisma";
import { resolvePlatformLanguageModel } from "@/features/ia/lib/router/pick-platform-model";
import type { AiProviderId } from "@/features/ia/lib/router/providers";
import { readIntegrationApiKey } from "@/features/integrations/lib/integration-api-key";
import { loadTrafegoSettings } from "./trafego-settings";
import { recordTrafegoAiUsage, type TrafegoAiFeature } from "./record-trafego-ai-usage";

/**
 * Modelo de IA do trafeGO (análise do criativo, textos e correção de anúncio). Chave da agência primeiro
 * (Anthropic, depois OpenAI); sem ela, a IA da plataforma na ordem do Admin (spec 0154).
 * Nunca a chave da empresa cliente: o uso é cobrado em Stars.
 */

const ANTHROPIC_MODEL_ID = "claude-haiku-4-5-20251001";
const OPENAI_FALLBACK_MODEL_ID = "gpt-4.1-mini";

export interface ReviewModel {
  model: LanguageModel;
  provider: AiProviderId;
  /** Id curto para o registro de uso de IA. */
  usageModelId: string;
  isAgencyKey: boolean;
}

async function resolveAgencyAnthropicKey(agencyOrganizationId: string): Promise<string | null> {
  const integration = await prisma.platformIntegration.findFirst({
    where: { organizationId: agencyOrganizationId, platform: "ANTHROPIC", isActive: true },
    select: { config: true },
  });
  return readIntegrationApiKey(integration?.config as Record<string, unknown> | null);
}

async function resolveAgencyOpenAiKey(agencyOrganizationId: string): Promise<string | null> {
  const integration = await prisma.platformIntegration.findFirst({
    where: { organizationId: agencyOrganizationId, platform: "OPENAI", isActive: true },
    select: { config: true },
  });
  return readIntegrationApiKey(integration?.config as Record<string, unknown> | null);
}

export async function resolveReviewModel(): Promise<ReviewModel | null> {
  const settings = await loadTrafegoSettings().catch(() => null);
  const agencyId = settings?.agencyOrganizationId ?? null;

  const agencyAnthropicKey = agencyId ? await resolveAgencyAnthropicKey(agencyId).catch(() => null) : null;
  if (agencyAnthropicKey) {
    return { model: createAnthropic({ apiKey: agencyAnthropicKey })(ANTHROPIC_MODEL_ID), provider: "anthropic", usageModelId: "claude-haiku-4-5", isAgencyKey: true };
  }
  const agencyOpenAiKey = agencyId ? await resolveAgencyOpenAiKey(agencyId).catch(() => null) : null;
  if (agencyOpenAiKey) {
    return { model: createOpenAI({ apiKey: agencyOpenAiKey })(OPENAI_FALLBACK_MODEL_ID), provider: "openai", usageModelId: OPENAI_FALLBACK_MODEL_ID, isAgencyKey: true };
  }

  // Sem chave da agência: IA da plataforma na ordem do Admin (spec 0154).
  const platformModel = await resolvePlatformLanguageModel({ provider: "anthropic", modelId: ANTHROPIC_MODEL_ID, requires: { vision: true } }).catch(() => null);
  if (!platformModel) return null;
  return { model: platformModel.model, provider: platformModel.provider, usageModelId: platformModel.modelId, isAgencyKey: false };
}

export async function recordReviewUsage(
  reviewModel: ReviewModel,
  feature: TrafegoAiFeature,
  usage: Parameters<typeof recordTrafegoAiUsage>[0]["usage"],
) {
  await recordTrafegoAiUsage({
    feature,
    provider: reviewModel.provider,
    modelId: reviewModel.usageModelId,
    usage,
    isAgencyKey: reviewModel.isAgencyKey,
  });
}
