"use client";

import { useState } from "react";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { GUIDE_ANCHORS } from "@/features/astro-guides/lib/anchors";
import {
  availableMetricKeys,
  defaultMetricKey,
  findReportMetric,
  type ReportMetricKey,
  type ReportMetricValues,
} from "../../lib/report-metrics";
import { formatMetricValue } from "../../lib/insights-metric-catalog";
import { useReportFolderEvolution } from "../../hooks/use-insights-report-folders";

export interface FolderEvolutionPoint {
  reportId: string;
  name: string;
  savedAt: string;
  metrics: ReportMetricValues;
}

export function FolderEvolutionChart({ folderId }: { folderId: string }) {
  const { data, isLoading } = useReportFolderEvolution(folderId);
  if (isLoading) return <Skeleton className="h-[340px] w-full rounded-xl" />;
  return <FolderEvolutionChartView points={data?.points ?? []} />;
}

/** Gráfico já com os pontos em mãos; usado na tela da pasta e na versão para imprimir. */
export function FolderEvolutionChartView({ points }: { points: FolderEvolutionPoint[] }) {
  const [chosenMetric, setChosenMetric] = useState<ReportMetricKey | null>(null);
  const metricKeys = availableMetricKeys(points);
  const metricKey =
    chosenMetric && metricKeys.includes(chosenMetric) ? chosenMetric : defaultMetricKey(points, metricKeys);
  const metric = metricKey ? findReportMetric(metricKey) : undefined;

  const chartData = metricKey
    ? points
        .filter((point) => point.metrics[metricKey] !== undefined)
        .map((point) => ({
          reportId: point.reportId,
          savedAtLabel: format(new Date(point.savedAt), "dd/MM HH:mm", { locale: ptBR }),
          name: point.name,
          value: point.metrics[metricKey] as number,
        }))
    : [];

  return (
    <Card>
      <CardContent className="space-y-3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold">Evolução dos relatórios</h3>
            <p className="text-xs text-muted-foreground">Cada ponto é um relatório salvo nesta pasta, em ordem de data.</p>
          </div>
          {metricKeys.length > 0 && metricKey && (
            <Select value={metricKey} onValueChange={(value) => setChosenMetric(value as ReportMetricKey)}>
              <SelectTrigger className="h-8 w-72 max-w-full text-xs" data-guide={GUIDE_ANCHORS.insightsFolderMetric.id}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {metricKeys.map((key) => {
                  const candidate = findReportMetric(key);
                  return (
                    <SelectItem key={key} value={key} className="text-xs">
                      {candidate?.label} · {candidate?.appLabel}
                    </SelectItem>
                  );
                })}
              </SelectContent>
            </Select>
          )}
        </div>

        {!metric || chartData.length < 2 ? (
          <div className="flex h-[260px] items-center justify-center rounded-lg border border-dashed px-6 text-center text-sm text-muted-foreground">
            Salve pelo menos 2 relatórios com os mesmos apps nesta pasta para ver a evolução. Em Visão Geral → Salvar
            relatório, escolha esta pasta.
          </div>
        ) : (
          <div className="h-[260px]">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartData} margin={{ top: 8, right: 16, left: 4, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                <XAxis
                  dataKey="reportId"
                  tick={{ fontSize: 11 }}
                  tickFormatter={(reportId: string) => chartData.find((point) => point.reportId === reportId)?.name ?? ""}
                />
                <YAxis tick={{ fontSize: 11 }} width={72} tickFormatter={(value: number) => formatMetricValue(value, metric.format)} />
                <Tooltip
                  formatter={(value: number) => [formatMetricValue(value, metric.format), metric.label]}
                  labelFormatter={(_reportId: string, payload) => {
                    const point = payload?.[0]?.payload as { name?: string; savedAtLabel?: string } | undefined;
                    return point?.name ? `${point.name} · salvo em ${point.savedAtLabel}` : "";
                  }}
                />
                <Line type="monotone" dataKey="value" stroke="var(--primary)" strokeWidth={2} dot={{ r: 4 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
