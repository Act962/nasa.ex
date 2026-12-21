import {
  CampanhasShell,
  CampanhasContent,
} from "@/features/campanhas/components/campanhas-shell";
import { BroadcastDetail } from "@/features/campanhas/components/broadcast-detail";

export default async function BroadcastDetailPage({
  params,
}: {
  params: Promise<{ broadcastId: string }>;
}) {
  const { broadcastId } = await params;
  return (
    <CampanhasShell>
      <CampanhasContent>
        <BroadcastDetail broadcastId={broadcastId} />
      </CampanhasContent>
    </CampanhasShell>
  );
}
