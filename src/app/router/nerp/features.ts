import { z } from "zod";
import { base } from "@/app/middlewares/base";
import { requiredAuthMiddleware } from "@/app/middlewares/auth";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import prisma from "@/lib/prisma";
import { IntegrationPlatform } from "@/generated/prisma/enums";
import type { Prisma } from "@/generated/prisma/client";
import { NERP_FEATURE_KEYS, withNerpFeatureDependencies } from "@/features/nerp/lib/features";
import { requireOrgAdmin } from "./_access";

// Escolha das funcionalidades do NERP que vão para a empresa (spec 0199, RF-4 e RF-5).
export const saveNerpFeatures = base
  .use(requiredAuthMiddleware)
  .use(requireOrgMiddleware)
  .input(z.object({ enabledFeatures: z.array(z.enum(NERP_FEATURE_KEYS)).min(1) }))
  .handler(async ({ input, context, errors }) => {
    await requireOrgAdmin(context.org.id, context.user.id);
    const integration = await prisma.platformIntegration.findUnique({
      where: { organizationId_platform: { organizationId: context.org.id, platform: IntegrationPlatform.NERP } },
      select: { id: true, config: true },
    });
    if (!integration) throw errors.NOT_FOUND({ message: "Integração com o NERP não conectada." });

    const enabledFeatures = withNerpFeatureDependencies(input.enabledFeatures);
    const config = { ...((integration.config ?? {}) as Record<string, unknown>), enabledFeatures };
    await prisma.platformIntegration.update({
      where: { id: integration.id },
      data: { config: config as Prisma.InputJsonValue },
    });
    return { enabledFeatures };
  });
