import { SidebarInset } from "@/components/ui/sidebar";
import { HeaderTracking } from "@/features/leads/components/header-tracking";
import { PlayGameEditor } from "@/features/play/components/panel/play-game-editor";

export default async function Page({ params }: { params: Promise<{ gameId: string }> }) {
  const { gameId } = await params;
  return (
    <SidebarInset className="min-h-full">
      <HeaderTracking title="Órbita Play" isTitleHidden />
      <div className="px-4 pt-2 pb-8 md:px-6">
        <PlayGameEditor gameId={gameId} />
      </div>
    </SidebarInset>
  );
}
