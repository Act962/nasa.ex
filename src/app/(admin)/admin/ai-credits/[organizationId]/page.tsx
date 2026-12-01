import { requireAdminSession } from "@/features/admin/lib/admin-utils";
import { AdminAiUsageDashboard } from "@/features/ai-credits/components/ai-usage/admin-ai-usage-dashboard";

const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export default async function AiUsageOrganizationPage({
  params,
  searchParams,
}: {
  params: Promise<{ organizationId: string }>;
  searchParams: Promise<{ from?: string; to?: string }>;
}) {
  await requireAdminSession();
  const [{ organizationId }, { from, to }] = await Promise.all([params, searchParams]);
  const hasValidPeriod = Boolean(from && to && DAY_PATTERN.test(from) && DAY_PATTERN.test(to));
  return (
    <AdminAiUsageDashboard
      organizationId={organizationId}
      initialFromDay={hasValidPeriod ? from : undefined}
      initialToDay={hasValidPeriod ? to : undefined}
    />
  );
}
