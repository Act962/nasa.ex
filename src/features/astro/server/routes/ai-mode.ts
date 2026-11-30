import { requiredAuthMiddleware } from "@/app/middlewares/auth";
import { base } from "@/app/middlewares/base";
import { z } from "zod";
import type { AiProviderId } from "@/features/ia/lib/router/providers";
import { getPlatformAiSettings } from "@/features/ia/lib/router/platform-ai-settings";
import {
  hasOwnAiKey,
  resolveAstroAiMode,
  resolveOrbitaPlatformModel,
  saveAstroAiMode,
} from "@/features/astro/lib/resolve-astro-ai-mode";

const PLATFORM_AI_INTEGRATION_NAME: Record<AiProviderId, string> = { openai: "OPENAI", google: "GEMINI", anthropic: "ANTHROPIC" };

/** IA do ASTRO na organização ativa (spec 0053): o que está valendo e a troca para o modelo ÓRBITA. */

export const getAstroAiMode = base
  .use(requiredAuthMiddleware)
  .route({ method: "GET", path: "/astro/ai-mode", summary: "Get the ASTRO AI mode of the active organization" })
  .handler(async ({ context, errors }) => {
    const organizationId = context.session.activeOrganizationId;
    if (!organizationId) throw errors.UNAUTHORIZED();
    const [mode, isOwnKeyConnected] = await Promise.all([
      resolveAstroAiMode(organizationId),
      hasOwnAiKey(organizationId),
    ]);
    // IAs que a equipe ÓRBITA mantém ativas para todos (ordem do Admin, spec 0154): aparecem em órbita do ASTRO.
    const [platformSettings, orbitaPlatformModel] = await Promise.all([getPlatformAiSettings(), resolveOrbitaPlatformModel()]);
    const platformAiPlatforms = platformSettings.providerOrder
      .filter((provider) => platformSettings.keys[provider])
      .map((provider) => PLATFORM_AI_INTEGRATION_NAME[provider]);
    return {
      mode,
      isOwnKeyConnected,
      platformModelId: orbitaPlatformModel.modelId,
      platformAiPlatforms,
    };
  });

export const setAstroAiMode = base
  .use(requiredAuthMiddleware)
  .route({ method: "POST", path: "/astro/ai-mode", summary: "Choose the ÓRBITA model for ASTRO" })
  .input(z.object({ mode: z.literal("PLATFORM") }))
  .handler(async ({ input, context, errors }) => {
    const organizationId = context.session.activeOrganizationId;
    if (!organizationId) throw errors.UNAUTHORIZED();
    await saveAstroAiMode(organizationId, input.mode);
    return { mode: await resolveAstroAiMode(organizationId) };
  });
