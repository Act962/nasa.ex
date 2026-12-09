import { requireAppView } from "@/features/permissions/server/require-app-view";

export default async function WebhooksLayout({ children }: { children: React.ReactNode }) {
  await requireAppView("webhooks");
  return children;
}
