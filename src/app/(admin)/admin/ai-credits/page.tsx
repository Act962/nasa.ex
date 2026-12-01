import { requireAdminSession } from "@/features/admin/lib/admin-utils";
import { AdminAiPage } from "@/features/ai-credits/components/admin-ai-page";

export default async function AiCreditsPage() {
  await requireAdminSession();
  return <AdminAiPage />;
}
