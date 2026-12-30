import { HeaderTracking } from "@/features/leads/components/header-tracking";

import { Suspense } from "react";
import {
  AgendaContainer,
  AgendaList,
  SkeletonAgendaList,
} from "@/features/agenda/components/agenda";
import { AppPinnedInsightsStrip } from "@/components/app-pinned-insights-strip";
import { AgendaHeaderDate } from "@/features/agenda/components/agenda-header-date";
import { AGENDA_HEADER_ACTIONS_ID } from "@/features/agenda/components/agenda-toolbar";

export default function Page() {
  return (
    <div className="h-full w-full min-w-0">
      <HeaderTracking
        title="Agendas"
        isTitleHidden
        slot={<AgendaHeaderDate />}
        isWidgetsHidden
        actionsSlotId={AGENDA_HEADER_ACTIONS_ID}
      />
      <AppPinnedInsightsStrip appModule="spacetime" />
      <AgendaContainer>
        <Suspense fallback={<SkeletonAgendaList />}>
          <AgendaList />
        </Suspense>
      </AgendaContainer>
    </div>
  );
}
