import { requireAppView } from "@/features/permissions/server/require-app-view";

export default async function FlowAstroEditorLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  await requireAppView("flowastro");
  return children;
}
