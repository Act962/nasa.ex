import { requireAppView } from "@/features/permissions/server/require-app-view";

export default async function PlayLayout({ children }: { children: React.ReactNode }) {
  await requireAppView("play");
  return children;
}
