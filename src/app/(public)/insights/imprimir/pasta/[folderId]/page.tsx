import { Suspense } from "react";
import { notFound } from "next/navigation";
import { Folder } from "lucide-react";
import prisma from "@/lib/prisma";
import { requirePrintSession } from "@/features/insights/server/print-access";
import { readReportMetrics } from "@/features/insights/lib/report-metrics";
import { FOLDER_EVOLUTION_MAX_REPORTS } from "@/features/insights/lib/report-folder-rules";
import { SavedReportDocument } from "@/features/insights/components/reports/saved-report-document";
import { ReportExportBar } from "@/features/insights/components/reports/report-export-bar";
import { FolderEvolutionChartView } from "@/features/insights/components/reports/folder-evolution-chart";

const EXPORT_TARGET_ID = "insights-folder-export";

export default async function PrintReportFolderPage({ params }: { params: Promise<{ folderId: string }> }) {
  const { folderId } = await params;
  const { userId, organizationId } = await requirePrintSession(`/insights/imprimir/pasta/${folderId}`);

  const folder = await prisma.insightReportFolder.findFirst({
    where: { id: folderId, organizationId, userId },
    select: { name: true, organization: { select: { name: true } } },
  });
  if (!folder) notFound();

  const reports = await prisma.savedInsightReport.findMany({
    where: { folderId, organizationId },
    orderBy: { createdAt: "asc" },
    take: FOLDER_EVOLUTION_MAX_REPORTS,
    include: { createdBy: { select: { name: true } } },
  });
  const points = reports.map((report) => ({
    reportId: report.id,
    name: report.name,
    savedAt: report.createdAt.toISOString(),
    metrics: readReportMetrics(report.snapshot, report.modules),
  }));

  return (
    <div className="min-h-screen bg-background">
      <div className="mx-auto max-w-[794px] px-4">
        <Suspense>
          <ReportExportBar targetId={EXPORT_TARGET_ID} fileName={folder.name} />
        </Suspense>
        <div id={EXPORT_TARGET_ID} className="space-y-10 bg-background p-6">
          <header className="flex items-center gap-3">
            <div className="flex size-12 items-center justify-center rounded-xl bg-warning/10">
              <Folder className="size-6 text-warning" />
            </div>
            <div>
              <p className="text-xs uppercase tracking-wide text-muted-foreground">
                Pasta de relatórios · {folder.organization.name}
              </p>
              <h1 className="text-2xl font-bold leading-tight">{folder.name}</h1>
              <p className="text-xs text-muted-foreground">
                {reports.length} relatório{reports.length === 1 ? "" : "s"}
              </p>
            </div>
          </header>

          <FolderEvolutionChartView points={points} />

          {reports.map((report) => (
            <section key={report.id} data-pdf-break-before className="break-before-page border-t pt-8">
              <SavedReportDocument
                report={{
                  name: report.name,
                  description: report.description,
                  snapshot: report.snapshot,
                  modules: report.modules,
                  aiNarrative: report.aiNarrative,
                  createdAt: report.createdAt,
                  authorName: report.createdBy?.name ?? null,
                  organizationName: folder.organization.name,
                }}
              />
            </section>
          ))}
          <p className="border-t pt-4 text-center text-xs text-muted-foreground">ÓRBITA Insights</p>
        </div>
      </div>
    </div>
  );
}
