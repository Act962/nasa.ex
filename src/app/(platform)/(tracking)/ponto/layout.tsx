import { requireAppView } from "@/features/permissions/server/require-app-view";

export default async function PontoLayout({ children }: { children: React.ReactNode }) {
  await requireAppView("ponto");
  return children;
}
