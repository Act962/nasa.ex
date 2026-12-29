import { InsightsSidebar } from "@/features/insights/components/insights-sidebar";
import { ReportTemplateGallery } from "@/features/insights/components/reports/report-template-gallery";

export default function ModelosPage() {
  return (
    <div className="flex h-full w-full min-w-0 flex-1">
      <InsightsSidebar />
      <div className="min-w-0 flex-1 overflow-auto px-4 py-6 sm:px-6">
        <ReportTemplateGallery />
      </div>
    </div>
  );
}
