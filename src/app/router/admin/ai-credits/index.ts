import { requireAdminMiddleware } from "@/app/middlewares/admin";
import { base } from "@/app/middlewares/base";
import { z } from "zod";
import { computeAiCreditsOverview, computePlatformUsageBreakdown } from "@/features/ai-credits/lib/compute-ai-credits";
import { createAiCreditEntry, deleteAiCreditEntry } from "@/features/ai-credits/lib/ai-credit-entries";
import { aiCreditEntryInputSchema } from "@/features/ai-credits/lib/ai-credit-entry-schema";
import { AI_PROVIDER_IDS } from "@/features/ia/lib/router/providers";
import {
  PlatformAiSettingsError,
  getPlatformAiAdminView,
  resetPlatformCircuit,
  savePlatformAiSettings,
} from "@/features/ia/server/platform-ai-admin";

/** Créditos de IA da plataforma no Admin (spec 0055, RF-4 e RF-6). */

const getAiCreditsOverview = base
  .use(requireAdminMiddleware)
  .route({ method: "GET", summary: "Admin — AI credits overview", tags: ["Admin"] })
  .handler(async () => {
    const [overview, breakdown] = await Promise.all([
      computeAiCreditsOverview({ organizationId: null }),
      computePlatformUsageBreakdown(),
    ]);
    return { ...overview, breakdown };
  });

const getAiCreditsAlertLevel = base
  .use(requireAdminMiddleware)
  .route({ method: "GET", summary: "Admin — worst AI credit level", tags: ["Admin"] })
  .handler(async () => {
    const overview = await computeAiCreditsOverview({ organizationId: null });
    const lowProviders = overview.providers.filter((summary) => summary.level === "warning" || summary.level === "critical");
    return {
      level: lowProviders.some((summary) => summary.level === "critical") ? "critical" : lowProviders.length > 0 ? "warning" : "ok",
      providers: lowProviders.map((summary) => ({ provider: summary.provider, level: summary.level, daysLeft: summary.daysLeft, balanceUsd: summary.balanceUsd })),
    };
  });

const addAiCreditEntry = base
  .use(requireAdminMiddleware)
  .route({ method: "POST", summary: "Admin — add AI credit entry", tags: ["Admin"] })
  .input(aiCreditEntryInputSchema)
  .handler(async ({ input, context }) =>
    createAiCreditEntry({ organizationId: null, createdById: context.adminUser.id, entry: input }),
  );

const removeAiCreditEntry = base
  .use(requireAdminMiddleware)
  .route({ method: "POST", summary: "Admin — remove AI credit entry", tags: ["Admin"] })
  .input(z.object({ id: z.string() }))
  .handler(async ({ input }) => deleteAiCreditEntry({ organizationId: null, entryId: input.id }));

const aiProviderIdSchema = z.enum(AI_PROVIDER_IDS as unknown as ["openai", "google", "anthropic"]);

/** IA da plataforma: ordem, chaves e circuit breaker (spec 0154). A chave nunca volta inteira. */
const getPlatformAi = base
  .use(requireAdminMiddleware)
  .route({ method: "GET", summary: "Admin — platform AI priority and keys", tags: ["Admin"] })
  .handler(async () => getPlatformAiAdminView());

const savePlatformAi = base
  .use(requireAdminMiddleware)
  .route({ method: "POST", summary: "Admin — save platform AI priority and keys", tags: ["Admin"] })
  .input(
    z.object({
      providerOrder: z.array(aiProviderIdSchema).max(AI_PROVIDER_IDS.length),
      keyUpdates: z
        .array(
          z.discriminatedUnion("action", [
            z.object({ provider: aiProviderIdSchema, action: z.literal("set"), apiKey: z.string().min(1).max(500) }),
            z.object({ provider: aiProviderIdSchema, action: z.literal("clear") }),
          ]),
        )
        .max(AI_PROVIDER_IDS.length * 2),
    }),
  )
  .handler(async ({ input, context, errors }) => {
    try {
      await savePlatformAiSettings({ ...input, updatedById: context.adminUser.id });
    } catch (saveError) {
      if (saveError instanceof PlatformAiSettingsError) throw errors.BAD_REQUEST({ message: saveError.message });
      throw saveError;
    }
    return getPlatformAiAdminView();
  });

const resetPlatformAiCircuit = base
  .use(requireAdminMiddleware)
  .route({ method: "POST", summary: "Admin — close platform AI circuit breaker", tags: ["Admin"] })
  .input(z.object({ provider: aiProviderIdSchema }))
  .handler(async ({ input }) => {
    resetPlatformCircuit(input.provider);
    return getPlatformAiAdminView();
  });

export const adminAiCreditsRouter = {
  overview: getAiCreditsOverview,
  alertLevel: getAiCreditsAlertLevel,
  addEntry: addAiCreditEntry,
  removeEntry: removeAiCreditEntry,
  platformAi: getPlatformAi,
  savePlatformAi,
  resetPlatformAiCircuit,
};
