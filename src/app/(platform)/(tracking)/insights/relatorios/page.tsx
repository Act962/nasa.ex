import { Suspense } from "react";
import { InsightsSidebar } from "@/features/insights/components/insights-sidebar";
import { SavedReportsView } from "@/features/insights/components/reports/saved-reports-view";

export default function RelatoriosPage() {
  return (
    <div className="flex h-full w-full min-w-0 flex-1">
      <InsightsSidebar />
      <div className="flex-1 min-w-0 overflow-auto px-4 sm:px-6 py-6">
        <Suspense>
          <SavedReportsView />
        </Suspense>
      </div>
    </div>
  );
}
