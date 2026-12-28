import { Suspense } from "react";
import { notFound } from "next/navigation";
import prisma from "@/lib/prisma";
import { requirePrintSession } from "@/features/insights/server/print-access";
import { SavedReportDocument } from "@/features/insights/components/reports/saved-report-document";
import { ReportExportBar } from "@/features/insights/components/reports/report-export-bar";

const EXPORT_TARGET_ID = "insights-report-export";

export default async function PrintSavedReportPage({ params }: { params: Promise<{ reportId: string }> }) {
  const { reportId } = await params;
  const { organizationId } = await requirePrintSession(`/insights/imprimir/relatorio/${reportId}`);

  const report = await prisma.savedInsightReport.findFirst({
    where: { id: reportId, organizationId },
    include: {
      createdBy: { select: { name: true } },
      organization: { select: { name: true } },
    },
  });
  if (!report) notFound();

  return (
    <div className="min-h-screen bg-background">
      <div className="mx-auto max-w-[794px] px-4">
        <Suspense>
          <ReportExportBar targetId={EXPORT_TARGET_ID} fileName={report.name} />
        </Suspense>
        <div id={EXPORT_TARGET_ID} className="bg-background p-6">
          <SavedReportDocument
            report={{
              name: report.name,
              description: report.description,
              snapshot: report.snapshot,
              modules: report.modules,
              aiNarrative: report.aiNarrative,
              createdAt: report.createdAt,
              authorName: report.createdBy?.name ?? null,
              organizationName: report.organization?.name ?? null,
            }}
          />
          <p className="mt-10 border-t pt-4 text-center text-xs text-muted-foreground">ÓRBITA Insights</p>
        </div>
      </div>
    </div>
  );
}
