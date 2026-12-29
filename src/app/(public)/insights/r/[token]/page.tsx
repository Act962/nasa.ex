import prisma from "@/lib/prisma";
import { notFound } from "next/navigation";
import { SavedReportDocument } from "@/features/insights/components/reports/saved-report-document";

interface PublicReportPageProps {
  params: Promise<{ token: string }>;
}

export default async function PublicReportPage({ params }: PublicReportPageProps) {
  const { token } = await params;

  const report = await prisma.savedInsightReport.findUnique({
    where: { shareToken: token },
    include: {
      createdBy: { select: { name: true, image: true } },
      organization: { select: { name: true, logo: true } },
    },
  });

  if (!report) {
    notFound();
  }

  return (
    <div className="min-h-screen bg-background">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8 sm:py-12">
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

        <footer className="mt-12 pt-6 border-t text-center text-xs text-muted-foreground">
          <p>Powered by ÓRBITA Insights</p>
        </footer>
      </div>
    </div>
  );
}
