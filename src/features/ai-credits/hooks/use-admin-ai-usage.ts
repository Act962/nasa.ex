import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { orpc } from "@/lib/orpc";
import type { AiUsageGranularity, AiUsageKeyFilter } from "@/features/ai-credits/lib/ai-usage-dashboard-types";

/** Dashboard "Uso de IA" do Admin (spec 0155). */
export function useAdminAiUsageDashboard(input: {
  fromDay: string;
  toDay: string;
  granularity: AiUsageGranularity;
  organizationId?: string | null;
  app?: string | null;
  provider?: string | null;
  keyFilter: AiUsageKeyFilter;
}) {
  return useQuery({ ...orpc.admin.aiUsage.dashboard.queryOptions({ input }), placeholderData: keepPreviousData });
}
