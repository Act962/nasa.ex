import { Suspense } from "react";
import { SidebarInset } from "@/components/ui/sidebar";
import { JourneyBoard } from "@/features/leads/components/client-journey/journey-board";

export default async function JornadaPage({ params }: { params: Promise<{ workspaceId: string }> }) {
  const { workspaceId } = await params;
  return (
    <SidebarInset className="min-h-full pb-8">
      <Suspense>
        <JourneyBoard workspaceId={workspaceId} />
      </Suspense>
    </SidebarInset>
  );
}
