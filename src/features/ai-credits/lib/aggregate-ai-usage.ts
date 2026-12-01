import { AI_RESOURCES, findAiResourceForUsage } from "@/features/ia/lib/ai-resources";
import { toKnownAiProvider } from "./ai-credit-types";
import { estimateOwnKeyCostBrl } from "@/features/ia/lib/ai-use-groups";
import { FALLBACK_USD_TO_BRL } from "@/features/ia/lib/token-pricing";
import type {
  AiUsageAppRow,
  AiUsageFunctionRow,
  AiUsageGranularity,
  AiUsageModelRow,
  AiUsageSeriesPoint,
  AiUsageTotals,
} from "./ai-usage-dashboard-types";

/**
 * Agrega as linhas já agrupadas pelo banco no formato do dashboard "Uso de IA" (spec 0155).
 * Puro: sem banco, conferido por `scripts/verify-ai-usage-dashboard.ts`.
 */

export interface AiUsageGroupRow {
  /** Dia em Brasília, AAAA-MM-DD. */
  day: string;
  organizationId: string;
  appSlug: string | null;
  feature: string | null;
  action: string;
  provider: string | null;
  modelId: string | null;
  usingCustomKey: boolean;
  calls: number;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  /** Soma do custo gravado nas linhas que tinham preço. */
  recordedCostBrl: number;
  /** Tokens das linhas da chave da plataforma gravadas sem preço: estimados pela tabela. */
  unpricedInputTokens: number;
  unpricedOutputTokens: number;
  /** Linhas da chave da plataforma sem preço e sem tokens (voz por minuto, por exemplo). */
  unpricedCallsWithoutTokens: number;
  revenueBrl: number;
}

export interface AggregatedAiUsage {
  totals: AiUsageTotals;
  series: AiUsageSeriesPoint[];
  apps: AiUsageAppRow[];
  functions: AiUsageFunctionRow[];
  models: AiUsageModelRow[];
  byOrganization: Map<string, { calls: number; totalTokens: number; costBrl: number; revenueBrl: number; tokensByApp: Map<string, number> }>;
  availableApps: string[];
  availableProviders: string[];
}

interface ClassifiedRow extends AiUsageGroupRow {
  app: string;
  functionKey: string;
  functionLabel: string;
  costBrl: number;
  isCostPartial: boolean;
}

export function classifyUsageRow(row: AiUsageGroupRow): { app: string; functionKey: string; functionLabel: string } {
  const resource = findAiResourceForUsage({ feature: row.feature, action: row.action });
  if (resource) return { app: resource.app, functionKey: resource.id, functionLabel: resource.label };
  // CB-1: fora do cadastro, mostra o nome técnico no app do mesmo prefixo, para não sumir do total.
  const technicalName = row.feature ?? row.action;
  const appOfPrefix = row.appSlug ? AI_RESOURCES.find((candidate) => candidate.id.startsWith(`${row.appSlug}.`))?.app : undefined;
  return { app: appOfPrefix ?? row.appSlug ?? "Outros", functionKey: `raw:${technicalName}`, functionLabel: technicalName };
}

/** Custo da linha em R$: chave da empresa estimada pelos tokens; plataforma = gravado + estimado do que veio sem preço. */
export function costOfUsageRow(row: AiUsageGroupRow, usdToBrlRate: number = FALLBACK_USD_TO_BRL): { costBrl: number; isCostPartial: boolean } {
  if (row.usingCustomKey) {
    const estimate = estimateOwnKeyCostBrl(row.modelId, row.inputTokens, row.outputTokens, usdToBrlRate);
    return { costBrl: estimate ?? 0, isCostPartial: estimate === null && row.calls > 0 };
  }
  const hasUnpricedTokens = row.unpricedInputTokens + row.unpricedOutputTokens > 0;
  const unpricedEstimate = hasUnpricedTokens ? estimateOwnKeyCostBrl(row.modelId, row.unpricedInputTokens, row.unpricedOutputTokens, usdToBrlRate) : 0;
  return {
    costBrl: row.recordedCostBrl + (unpricedEstimate ?? 0),
    isCostPartial: (hasUnpricedTokens && unpricedEstimate === null) || row.unpricedCallsWithoutTokens > 0,
  };
}

/** Segunda-feira da semana do dia, AAAA-MM-DD. */
export function weekStartOf(day: string): string {
  const date = new Date(`${day}T00:00:00Z`);
  const daysSinceMonday = (date.getUTCDay() + 6) % 7;
  date.setUTCDate(date.getUTCDate() - daysSinceMonday);
  return date.toISOString().slice(0, 10);
}

function emptyTotals(): AiUsageTotals {
  return { calls: 0, inputTokens: 0, outputTokens: 0, totalTokens: 0, costBrl: 0, platformCostBrl: 0, revenueBrl: 0, platformRevenueBrl: 0, activeOrganizations: 0, hasUnpricedUsage: false };
}

function addTo<Row extends { calls: number; totalTokens: number; costBrl: number }>(map: Map<string, Row>, key: string, create: () => Row, row: ClassifiedRow) {
  const entry = map.get(key) ?? create();
  entry.calls += row.calls;
  entry.totalTokens += row.totalTokens;
  entry.costBrl += row.costBrl;
  map.set(key, entry);
  return entry;
}

const byTokensDesc = <Row extends { totalTokens: number; costBrl: number }>(left: Row, right: Row) =>
  right.totalTokens - left.totalTokens || right.costBrl - left.costBrl;

export function aggregateAiUsage(
  rows: AiUsageGroupRow[],
  options: { granularity: AiUsageGranularity; appFilter?: string | null; providerFilter?: string | null; usdToBrlRate?: number },
): AggregatedAiUsage {
  const classifiedRows: ClassifiedRow[] = rows.map((row) => ({
    ...row,
    provider: toKnownAiProvider(row.provider, row.modelId) ?? row.provider,
    ...classifyUsageRow(row),
    ...costOfUsageRow(row, options.usdToBrlRate),
  }));
  // Todos os apps com IA no cadastro, mesmo sem uso no período, mais os que só aparecem no uso (CB-1).
  const availableApps = [...new Set([...AI_RESOURCES.map((resource) => resource.app), ...classifiedRows.map((row) => row.app)])].sort((left, right) =>
    left.localeCompare(right, "pt-BR"),
  );
  const availableProviders = [...new Set(classifiedRows.map((row) => row.provider).filter((provider): provider is string => Boolean(provider)))].sort();
  const visibleRows = classifiedRows.filter(
    (row) => (!options.appFilter || row.app === options.appFilter) && (!options.providerFilter || row.provider === options.providerFilter),
  );

  const totals = emptyTotals();
  const seriesByBucket = new Map<string, AiUsageSeriesPoint>();
  const apps = new Map<string, AiUsageAppRow>();
  const functions = new Map<string, AiUsageFunctionRow>();
  const models = new Map<string, AiUsageModelRow>();
  const byOrganization: AggregatedAiUsage["byOrganization"] = new Map();

  for (const row of visibleRows) {
    totals.calls += row.calls;
    totals.inputTokens += row.inputTokens;
    totals.outputTokens += row.outputTokens;
    totals.totalTokens += row.totalTokens;
    totals.costBrl += row.costBrl;
    totals.revenueBrl += row.revenueBrl;
    if (!row.usingCustomKey) {
      totals.platformCostBrl += row.costBrl;
      totals.platformRevenueBrl += row.revenueBrl;
    }
    totals.hasUnpricedUsage ||= row.isCostPartial;

    const bucket = options.granularity === "week" ? weekStartOf(row.day) : row.day;
    const point = seriesByBucket.get(bucket) ?? { bucket, totalTokens: 0, costBrl: 0, tokensByApp: {}, costByApp: {} };
    point.totalTokens += row.totalTokens;
    point.costBrl += row.costBrl;
    point.tokensByApp[row.app] = (point.tokensByApp[row.app] ?? 0) + row.totalTokens;
    point.costByApp[row.app] = (point.costByApp[row.app] ?? 0) + row.costBrl;
    seriesByBucket.set(bucket, point);

    addTo(apps, row.app, () => ({ app: row.app, calls: 0, totalTokens: 0, costBrl: 0 }), row);
    const functionEntry = addTo(
      functions,
      row.functionKey,
      () => ({ key: row.functionKey, app: row.app, label: row.functionLabel, calls: 0, totalTokens: 0, costBrl: 0, hasUnpricedUsage: false }),
      row,
    );
    functionEntry.hasUnpricedUsage ||= row.isCostPartial;
    const keySource = row.usingCustomKey ? "organization" : "platform";
    const modelKey = `${row.provider ?? "?"}|${row.modelId ?? "?"}|${keySource}`;
    addTo(models, modelKey, () => ({ key: modelKey, provider: row.provider ?? "—", modelId: row.modelId ?? "—", keySource, calls: 0, totalTokens: 0, costBrl: 0 }), row);

    const organizationEntry = byOrganization.get(row.organizationId) ?? { calls: 0, totalTokens: 0, costBrl: 0, revenueBrl: 0, tokensByApp: new Map<string, number>() };
    organizationEntry.calls += row.calls;
    organizationEntry.totalTokens += row.totalTokens;
    organizationEntry.costBrl += row.costBrl;
    organizationEntry.revenueBrl += row.revenueBrl;
    organizationEntry.tokensByApp.set(row.app, (organizationEntry.tokensByApp.get(row.app) ?? 0) + row.totalTokens);
    byOrganization.set(row.organizationId, organizationEntry);
  }
  totals.activeOrganizations = byOrganization.size;

  return {
    totals,
    series: [...seriesByBucket.values()].sort((left, right) => left.bucket.localeCompare(right.bucket)),
    apps: [...apps.values()].sort(byTokensDesc),
    functions: [...functions.values()].sort(byTokensDesc),
    models: [...models.values()].sort(byTokensDesc),
    byOrganization,
    availableApps,
    availableProviders,
  };
}

export function topAppOf(tokensByApp: Map<string, number>): string | null {
  let topApp: string | null = null;
  let topTokens = -1;
  for (const [app, tokens] of tokensByApp) {
    if (tokens > topTokens) {
      topApp = app;
      topTokens = tokens;
    }
  }
  return topApp;
}
