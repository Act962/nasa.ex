import {
  CampanhasShell,
  CampanhasContent,
} from "@/features/campanhas/components/campanhas-shell";
import { AnalyticsView } from "@/features/campanhas/components/analytics-view";

export default function CampanhasAnalyticsPage() {
  return (
    <CampanhasShell>
      <CampanhasContent>
        <AnalyticsView />
      </CampanhasContent>
    </CampanhasShell>
  );
}
