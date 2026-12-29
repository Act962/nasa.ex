// Números que um relatório salvo guardou no snapshot, para o gráfico de evolução das pastas (spec 0200).
// Usa o mesmo catálogo de indicadores que a tela do relatório mostra, para o gráfico bater com o relatório.
import { METRIC_CATALOG, SECTION_META, resolveDataPath, type MetricDef } from "./insights-metric-catalog";

/** Chave de um indicador: "<app>:<indicador>", ex.: "forms:totalResponses". */
export type ReportMetricKey = string;
export type ReportMetricValues = Record<ReportMetricKey, number>;

type JsonRecord = Record<string, unknown>;

const CHARTABLE_METRICS = METRIC_CATALOG.filter((metric) => metric.format !== "ranking");

export function reportMetricKey(metric: Pick<MetricDef, "appModule" | "key">): ReportMetricKey {
  return `${metric.appModule}:${metric.key}`;
}

const METRICS_BY_KEY = new Map(CHARTABLE_METRICS.map((metric) => [reportMetricKey(metric), metric]));

export function findReportMetric(key: ReportMetricKey) {
  const metric = METRICS_BY_KEY.get(key);
  if (!metric) return undefined;
  return { ...metric, appLabel: SECTION_META[metric.appModule]?.label ?? metric.appModule };
}

function asRecord(value: unknown): JsonRecord | null {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as JsonRecord) : null;
}

function toNumber(value: unknown): number | undefined {
  const parsed = typeof value === "string" ? Number.parseFloat(value) : value;
  return typeof parsed === "number" && Number.isFinite(parsed) ? parsed : undefined;
}

/**
 * O catálogo aponta para o payload dos apps ("forms.totalResponses"), para o resumo do Tracking
 * ("summary.totalLeads") e para o Meta Ads ("metaAds.leads"); no snapshot eles ficam em `apps`,
 * `summary` e `metaAds`. Snapshots antigos sem algum desses blocos só ficam sem aqueles números.
 */
export function readReportMetrics(snapshot: unknown, reportModules?: unknown): ReportMetricValues {
  const root = asRecord(snapshot) ?? {};
  // O snapshot guarda todos os apps; o gráfico só oferece os que a pessoa marcou ao salvar.
  const selectedModules = Array.isArray(reportModules) && reportModules.length > 0 ? new Set(reportModules) : null;
  const payload: JsonRecord = {
    ...(asRecord(root.apps) ?? {}),
    summary: asRecord(root.summary) ?? asRecord(root.tracking) ?? undefined,
    metaAds: asRecord(root.metaAds) ?? undefined,
  };

  const values: ReportMetricValues = {};
  for (const metric of CHARTABLE_METRICS) {
    if (selectedModules && !selectedModules.has(metric.appModule)) continue;
    const value = toNumber(resolveDataPath(payload, metric.dataPath));
    if (value !== undefined) values[reportMetricKey(metric)] = value;
  }
  return values;
}

/** Indicadores que pelo menos 2 relatórios têm: só esses fazem sentido no gráfico (RF-7). */
export function availableMetricKeys(points: { metrics: ReportMetricValues }[]): ReportMetricKey[] {
  return CHARTABLE_METRICS.map(reportMetricKey).filter(
    (key) => points.filter((point) => point.metrics[key] !== undefined).length >= 2,
  );
}

/** Abre no primeiro indicador que mudou entre os relatórios; uma linha reta no zero não mostra nada. */
export function defaultMetricKey(points: { metrics: ReportMetricValues }[], keys: ReportMetricKey[]) {
  const changed = keys.find((key) => {
    const values = points.map((point) => point.metrics[key]).filter((value) => value !== undefined);
    return new Set(values).size > 1;
  });
  return changed ?? keys.find((key) => points.some((point) => (point.metrics[key] ?? 0) !== 0)) ?? keys[0];
}
