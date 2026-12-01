"use client";

import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";
import { ChartContainer, ChartLegend, ChartLegendContent, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { CHART_MUTED_FILL, CHART_PALETTE } from "@/lib/chart-palette";
import { formatTokens } from "@/features/ai-credits/lib/format-ai-credits";
import { formatBrl } from "@/features/ia/lib/format-brl";
import { formatDayLabel } from "@/features/ai-credits/lib/ai-usage-period";
import type { AiUsageAppRow, AiUsageSeriesPoint } from "@/features/ai-credits/lib/ai-usage-dashboard-types";

/** Uso por dia ou semana, empilhado por app (spec 0155, RF-5). Os 5 apps maiores têm cor; o resto vira "Outros". */

const MAX_COLORED_APPS = 5;
const OTHERS_KEY = "outros";

export type AiUsageChartMetric = "tokens" | "cost";

function seriesKeyOf(app: string): string {
  return `app_${app.normalize("NFD").replace(/[^a-zA-Z0-9]/g, "_").toLowerCase()}`;
}

export function AiUsageChart({ series, apps, metric }: { series: AiUsageSeriesPoint[]; apps: AiUsageAppRow[]; metric: AiUsageChartMetric }) {
  const coloredApps = apps.slice(0, MAX_COLORED_APPS).map((appRow) => appRow.app);
  const hasOthers = apps.length > MAX_COLORED_APPS;

  const chartConfig: ChartConfig = Object.fromEntries([
    ...coloredApps.map((app, index) => [seriesKeyOf(app), { label: app, color: CHART_PALETTE[index] }]),
    ...(hasOthers ? [[OTHERS_KEY, { label: "Outros", color: CHART_MUTED_FILL }]] : []),
  ]);

  const chartData = series.map((point) => {
    const valuesByApp = metric === "tokens" ? point.tokensByApp : point.costByApp;
    const datum: Record<string, number | string> = { bucket: formatDayLabel(point.bucket) };
    let othersValue = 0;
    for (const [app, value] of Object.entries(valuesByApp)) {
      if (coloredApps.includes(app)) datum[seriesKeyOf(app)] = value;
      else othersValue += value;
    }
    if (hasOthers) datum[OTHERS_KEY] = othersValue;
    return datum;
  });

  const formatValue = (value: number) => (metric === "tokens" ? formatTokens(value) : formatBrl(value));

  return (
    <ChartContainer config={chartConfig} className="aspect-auto h-64 w-full">
      <BarChart data={chartData} margin={{ left: 4, right: 4 }}>
        <CartesianGrid vertical={false} />
        <XAxis dataKey="bucket" tickLine={false} axisLine={false} tickMargin={8} minTickGap={16} />
        <YAxis tickLine={false} axisLine={false} width={64} tickFormatter={(value: number) => formatValue(value)} />
        <ChartTooltip
          content={
            <ChartTooltipContent
              formatter={(value, name) => (
                <div className="flex w-full justify-between gap-4">
                  <span className="text-muted-foreground">{chartConfig[String(name)]?.label ?? String(name)}</span>
                  <span className="font-medium tabular-nums">{formatValue(Number(value))}</span>
                </div>
              )}
            />
          }
        />
        <ChartLegend content={<ChartLegendContent />} />
        {Object.keys(chartConfig).map((seriesKey, index, seriesKeys) => (
          <Bar
            key={seriesKey}
            dataKey={seriesKey}
            stackId="usage"
            fill={`var(--color-${seriesKey})`}
            radius={index === seriesKeys.length - 1 ? [4, 4, 0, 0] : 0}
          />
        ))}
      </BarChart>
    </ChartContainer>
  );
}
