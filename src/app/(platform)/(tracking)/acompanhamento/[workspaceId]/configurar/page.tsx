import { SidebarInset } from "@/components/ui/sidebar";
import { ClientJourneyConfig } from "@/features/leads/components/client-journey-config";

export default async function ConfigurarJornadaPage({ params }: { params: Promise<{ workspaceId: string }> }) {
  const { workspaceId } = await params;
  return (
    <SidebarInset className="min-h-full pb-8">
      <ClientJourneyConfig workspaceId={workspaceId} />
    </SidebarInset>
  );
}
