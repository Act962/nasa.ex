import { Calendar, FileBarChart2, User as UserIcon } from "lucide-react";
import { PublicReportClient } from "./public-report-client";

export interface SavedReportDocumentData {
  name: string;
  description: string | null;
  snapshot: unknown;
  modules: unknown;
  aiNarrative: string | null;
  createdAt: Date;
  authorName: string | null;
  organizationName: string | null;
}

function narrativeToHtml(narrative: string) {
  return narrative
    .split("\n")
    .map((line) => {
      if (!line.trim()) return "<br/>";
      const escaped = line.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
      return `<p style="margin:4px 0">${escaped.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")}</p>`;
    })
    .join("");
}

/** Conteúdo de um relatório salvo: usado na página pública e nas versões para imprimir/baixar. */
export function SavedReportDocument({ report }: { report: SavedReportDocumentData }) {
  const snapshot = (report.snapshot ?? {}) as Record<string, unknown>;
  const modules = (Array.isArray(report.modules) ? report.modules : []) as string[];
  const period = snapshot.period as { startDate?: string; endDate?: string } | undefined;
  const periodLabel =
    period?.startDate && period?.endDate
      ? `${new Date(period.startDate).toLocaleDateString("pt-BR")} a ${new Date(period.endDate).toLocaleDateString("pt-BR")}`
      : "Período não informado";

  return (
    <article>
      <header className="mb-8">
        <div className="mb-4 flex items-center gap-3">
          <div className="flex size-12 items-center justify-center rounded-xl bg-info">
            <FileBarChart2 className="size-6 text-white" />
          </div>
          <div>
            <p className="text-xs uppercase tracking-wide text-muted-foreground">Relatório ÓRBITA Insights</p>
            <h1 className="text-2xl font-bold leading-tight sm:text-3xl">{report.name}</h1>
          </div>
        </div>
        {report.description && <p className="max-w-2xl text-sm text-muted-foreground">{report.description}</p>}
        <div className="mt-4 flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
          <span className="flex items-center gap-1.5">
            <Calendar className="size-3.5" />
            {periodLabel}
          </span>
          <span className="flex items-center gap-1.5">
            <UserIcon className="size-3.5" />
            {report.authorName ?? "Anônimo"} · {report.organizationName ?? ""}
          </span>
          <span>Salvo em {report.createdAt.toLocaleDateString("pt-BR")}</span>
        </div>
      </header>

      <PublicReportClient snapshot={snapshot} modules={modules} />

      {report.aiNarrative && (
        <div className="mt-6 rounded-2xl border bg-card p-6">
          <h2 className="mb-3 text-base font-semibold">Análise por IA</h2>
          <div
            className="prose prose-sm max-w-none text-sm leading-relaxed dark:prose-invert"
            dangerouslySetInnerHTML={{ __html: narrativeToHtml(report.aiNarrative) }}
          />
        </div>
      )}
    </article>
  );
}
