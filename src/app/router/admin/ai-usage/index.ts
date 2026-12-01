import { requireAdminMiddleware } from "@/app/middlewares/admin";
import { base } from "@/app/middlewares/base";
import { z } from "zod";
import { InvalidAiUsagePeriodError, loadAiUsageDashboard } from "@/features/ai-credits/server/load-ai-usage-dashboard";

/** Dashboard "Uso de IA" do Admin (spec 0155). Só admin do sistema (CA-5). */

const dayString = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

const getAiUsageDashboard = base
  .use(requireAdminMiddleware)
  .route({ method: "GET", summary: "Admin — AI usage dashboard", tags: ["Admin"] })
  .input(
    z.object({
      fromDay: dayString,
      toDay: dayString,
      granularity: z.enum(["day", "week"]).default("day"),
      organizationId: z.string().max(64).nullish(),
      app: z.string().max(80).nullish(),
      provider: z.string().max(40).nullish(),
      keyFilter: z.enum(["all", "platform", "organization"]).default("all"),
    }),
  )
  .handler(async ({ input, errors }) => {
    try {
      return await loadAiUsageDashboard(input);
    } catch (loadError) {
      if (loadError instanceof InvalidAiUsagePeriodError) throw errors.BAD_REQUEST({ message: loadError.message });
      throw loadError;
    }
  });

export const adminAiUsageRouter = {
  dashboard: getAiUsageDashboard,
};
