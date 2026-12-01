import "server-only";

import type { LanguageModel } from "ai";
import prisma from "@/lib/prisma";
import { readIntegrationApiKey } from "@/features/integrations/lib/integration-api-key";
import type { CapabilityRequirements } from "@/features/ia/lib/router/model-catalog";
import { pickPlatformModel } from "@/features/ia/lib/router/pick-platform-model";
import { buildLanguageModel, type AiProviderId } from "@/features/ia/lib/router/providers";

/**
 * Modelo das tarefas que nasceram no Claude (extração de marca, guia, orçamento, logo, evento por imagem).
 *
 * Primeiro a IA da plataforma na ordem do Admin (spec 0154); sem chave da plataforma, a Anthropic que a
 * empresa cadastrou em Integrações ou num Planner — a mesma ordem de antes, com a plataforma configurável.
 */

const TASK_MODEL_HINT = { provider: "anthropic", modelId: "claude-haiku-4-5-20251001" } as const;

export interface TaskModel {
  model: LanguageModel;
  provider: AiProviderId;
  modelId: string;
  keySource: "platform" | "organization";
}

async function resolveOrganizationAnthropicApiKey(organizationId: string): Promise<string | null> {
  const integration = await prisma.platformIntegration.findFirst({
    where: { organizationId, platform: "ANTHROPIC", isActive: true },
    select: { config: true },
  });
  const integrationKey = readIntegrationApiKey(integration?.config as Record<string, unknown> | null);
  if (integrationKey) return integrationKey;

  const planner = await prisma.nasaPlanner.findFirst({
    where: { organizationId, anthropicApiKey: { not: null } },
    select: { anthropicApiKey: true },
    orderBy: { updatedAt: "desc" },
  });
  return planner?.anthropicApiKey ?? null;
}

/** Nulo quando não há chave nenhuma: quem chama mostra como configurar. */
export async function resolveTaskModel(params: {
  organizationId: string;
  requires?: CapabilityRequirements;
}): Promise<TaskModel | null> {
  const platformChoice = await pickPlatformModel({ ...TASK_MODEL_HINT, requires: params.requires });
  if (platformChoice) {
    return {
      model: buildLanguageModel(platformChoice.provider, platformChoice.apiKey, platformChoice.modelId),
      provider: platformChoice.provider,
      modelId: platformChoice.modelId,
      keySource: "platform",
    };
  }

  const organizationKey = await resolveOrganizationAnthropicApiKey(params.organizationId);
  if (!organizationKey) return null;
  return {
    model: buildLanguageModel("anthropic", organizationKey, TASK_MODEL_HINT.modelId, { organizationId: params.organizationId }),
    provider: "anthropic",
    modelId: TASK_MODEL_HINT.modelId,
    keySource: "organization",
  };
}

export const NO_TASK_MODEL_MESSAGE =
  "Nenhuma IA disponível. Peça ao admin para configurar a IA da plataforma ou cadastre a chave da Anthropic em Integrações.";
