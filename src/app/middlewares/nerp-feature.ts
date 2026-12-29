import { base } from "./base";
import prisma from "@/lib/prisma";
import { IntegrationPlatform } from "@/generated/prisma/enums";
import {
  isNerpFeatureEnabled,
  nerpFeatureLabel,
  readEnabledNerpFeatures,
  type NerpFeatureKey,
} from "@/features/nerp/lib/features";

// Recusa rota de funcionalidade do NERP que a empresa desligou (spec 0199, RF-7).
// Sem integração, a rota segue a regra dela (o ranking, por exemplo, funciona por planilha).
export function requireNerpFeature(feature: NerpFeatureKey) {
  return base
    .$context<{ headers: Headers; user: { id: string }; org: { id: string } }>()
    .middleware(async ({ context, next, errors }) => {
      const integration = await prisma.platformIntegration.findUnique({
        where: { organizationId_platform: { organizationId: context.org.id, platform: IntegrationPlatform.NERP } },
        select: { config: true },
      });
      if (integration) {
        const config = (integration.config ?? {}) as { enabledFeatures?: unknown };
        if (!isNerpFeatureEnabled(readEnabledNerpFeatures(config.enabledFeatures), feature)) {
          throw errors.FORBIDDEN({
            message: `${nerpFeatureLabel(feature)} do NERP não está ligado para esta empresa. Peça a um administrador.`,
          });
        }
      }
      return next();
    });
}
