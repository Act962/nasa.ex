/** Contrato do dashboard "Uso de IA" do Admin (spec 0155). Sem dependência de servidor: usado pela tela. */

export type AiUsageKeyFilter = "all" | "platform" | "organization";
export type AiUsageGranularity = "day" | "week";

export interface AiUsageTotals {
  calls: number;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  /** Custo para a plataforma (chave dela) mais o estimado da chave da empresa. */
  costBrl: number;
  /** Só o que saiu da chave da plataforma: é o que a plataforma pagou. */
  platformCostBrl: number;
  revenueBrl: number;
  /** Receita só do que rodou na chave da plataforma: é a base da margem. */
  platformRevenueBrl: number;
  activeOrganizations: number;
  /** Houve uso sem preço conhecido: o custo é parcial (CB-2). */
  hasUnpricedUsage: boolean;
}

export interface AiUsageSeriesPoint {
  /** Início do dia ou da semana (segunda), AAAA-MM-DD em Brasília. */
  bucket: string;
  totalTokens: number;
  costBrl: number;
  tokensByApp: Record<string, number>;
  costByApp: Record<string, number>;
}

export interface AiUsageAppRow {
  app: string;
  calls: number;
  totalTokens: number;
  costBrl: number;
}

export interface AiUsageFunctionRow {
  key: string;
  app: string;
  label: string;
  calls: number;
  totalTokens: number;
  costBrl: number;
  hasUnpricedUsage: boolean;
}

export interface AiUsageModelRow {
  key: string;
  provider: string;
  modelId: string;
  keySource: "platform" | "organization";
  calls: number;
  totalTokens: number;
  costBrl: number;
}

export interface AiUsageOrganizationRow {
  organizationId: string;
  name: string;
  calls: number;
  totalTokens: number;
  costBrl: number;
  revenueBrl: number;
  topApp: string | null;
}

export interface AiUsagePersonRow {
  id: string | null;
  name: string;
  calls: number;
  totalTokens: number;
  costBrl: number;
}

export interface AiUsageDashboard {
  from: string;
  to: string;
  granularity: AiUsageGranularity;
  usdToBrlRate: number;
  /** Nome da empresa no detalhe (RF-8), mesmo sem uso no período. */
  organizationName: string | null;
  totals: AiUsageTotals;
  previousTotals: AiUsageTotals;
  series: AiUsageSeriesPoint[];
  apps: AiUsageAppRow[];
  functions: AiUsageFunctionRow[];
  models: AiUsageModelRow[];
  organizations: AiUsageOrganizationRow[];
  /** Preenchidos só no detalhe de uma empresa (RF-8). */
  users: AiUsagePersonRow[];
  trackings: AiUsagePersonRow[];
  /** Opções dos filtros, a partir do que houve no período. */
  availableApps: string[];
  availableProviders: string[];
}
