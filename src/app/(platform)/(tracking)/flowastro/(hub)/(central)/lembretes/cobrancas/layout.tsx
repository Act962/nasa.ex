import { requireAppView } from "@/features/permissions/server/require-app-view";

export default async function FlowAstroPaymentsLayout({ children }: { children: React.ReactNode }) {
  await requireAppView("payment");
  return children;
}
