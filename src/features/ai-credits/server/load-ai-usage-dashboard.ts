import "server-only";

import prisma from "@/lib/prisma";
import { Prisma } from "@/generated/prisma/client";
import { getMonetarySettings } from "@/features/stars/lib/metering";
import { aggregateAiUsage, classifyUsageRow, costOfUsageRow, topAppOf, type AiUsageGroupRow } from "../lib/aggregate-ai-usage";
import { toKnownAiProvider } from "../lib/ai-credit-types";
import type { AiUsageDashboard, AiUsageGranularity, AiUsageKeyFilter, AiUsagePersonRow } from "../lib/ai-usage-dashboard-types";

/** Dashboard "Uso de IA" do Admin (spec 0155): agrega `usage_event` no banco, sem trazer linha por linha (RNF-1). */

const DAY_MS = 24 * 60 * 60_000;
/** Brasília é UTC-3 o ano todo desde 2019. */
const SAO_PAULO_OFFSET_MS = 3 * 60 * 60_000;
export const MAX_PERIOD_DAYS = 366;
const MAX_PEOPLE_ROWS = 50;

/** Só IA: mensagem de WhatsApp, armazenamento e e-mail ficam fora (CA-2). */
const AI_USAGE_KINDS = ["LLM", "EMBEDDING", "IMAGE", "VIDEO", "TRANSCRIPTION", "REALTIME", "OTHER"] as const;

export interface AiUsageDashboardInput {
  /** Primeiro e último dia do período, AAAA-MM-DD em Brasília, inclusive. */
  fromDay: string;
  toDay: string;
  granularity: AiUsageGranularity;
  organizationId?: string | null;
  app?: string | null;
  provider?: string | null;
  keyFilter: AiUsageKeyFilter;
}

export class InvalidAiUsagePeriodError extends Error {}

function saoPauloDayStart(day: string): Date {
  return new Date(Date.parse(`${day}T00:00:00Z`) + SAO_PAULO_OFFSET_MS);
}

/** Converte os dias de Brasília em instantes UTC [início, fim) e valida o tamanho (CA-4). */
export function resolvePeriod(fromDay: string, toDay: string): { since: Date; until: Date; lengthMs: number } {
  const since = saoPauloDayStart(fromDay);
  const until = new Date(saoPauloDayStart(toDay).getTime() + DAY_MS);
  const lengthMs = until.getTime() - since.getTime();
  if (Number.isNaN(lengthMs) || lengthMs <= 0) throw new InvalidAiUsagePeriodError("O fim do período precisa ser depois do início.");
  if (lengthMs > MAX_PERIOD_DAYS * DAY_MS) throw new InvalidAiUsagePeriodError(`O período pode ter no máximo ${MAX_PERIOD_DAYS} dias.`);
  return { since, until, lengthMs };
}

function buildFilters(input: AiUsageDashboardInput, since: Date, until: Date): Prisma.Sql {
  const conditions: Prisma.Sql[] = [
    // Literais sem cast na coluna: o Postgres compara como enum e usa o índice (kind, created_at) (RNF-2).
    Prisma.sql`kind IN (${Prisma.raw(AI_USAGE_KINDS.map((kind) => `'${kind}'`).join(", "))})`,
    Prisma.sql`created_at >= ${since}`,
    Prisma.sql`created_at < ${until}`,
  ];
  if (input.organizationId) conditions.push(Prisma.sql`organization_id = ${input.organizationId}`);
  if (input.keyFilter === "platform") conditions.push(Prisma.sql`using_custom_key = false`);
  if (input.keyFilter === "organization") conditions.push(Prisma.sql`using_custom_key = true`);
  return Prisma.join(conditions, " AND ");
}

interface RawGroupRow {
  day: string;
  organization_id: string;
  app_slug: string | null;
  feature: string | null;
  action: string;
  provider: string | null;
  model_id: string | null;
  using_custom_key: boolean;
  calls: bigint;
  input_tokens: bigint | null;
  output_tokens: bigint | null;
  total_tokens: bigint | null;
  recorded_cost_brl: number | null;
  unpriced_input_tokens: bigint | null;
  unpriced_output_tokens: bigint | null;
  unpriced_calls_without_tokens: bigint | null;
  revenue_brl: number | null;
}

async function loadGroupRows(input: AiUsageDashboardInput, since: Date, until: Date): Promise<AiUsageGroupRow[]> {
  const rawRows = await prisma.$queryRaw<RawGroupRow[]>`
    SELECT
      to_char(created_at AT TIME ZONE 'UTC' AT TIME ZONE 'America/Sao_Paulo', 'YYYY-MM-DD') AS day,
      organization_id, app_slug, feature, action, provider, model_id, using_custom_key,
      COUNT(*) AS calls,
      SUM(input_tokens) AS input_tokens,
      SUM(output_tokens) AS output_tokens,
      SUM(COALESCE(total_tokens, COALESCE(input_tokens, 0) + COALESCE(output_tokens, 0))) AS total_tokens,
      SUM(cost_brl)::float8 AS recorded_cost_brl,
      SUM(CASE WHEN cost_brl IS NULL AND NOT using_custom_key THEN input_tokens ELSE 0 END) AS unpriced_input_tokens,
      SUM(CASE WHEN cost_brl IS NULL AND NOT using_custom_key THEN output_tokens ELSE 0 END) AS unpriced_output_tokens,
      SUM(CASE WHEN cost_brl IS NULL AND NOT using_custom_key AND COALESCE(total_tokens, 0) = 0 THEN 1 ELSE 0 END) AS unpriced_calls_without_tokens,
      SUM(revenue_brl)::float8 AS revenue_brl
    FROM usage_event
    WHERE ${buildFilters(input, since, until)}
    GROUP BY 1, 2, 3, 4, 5, 6, 7, 8
  `;
  return rawRows.map((rawRow) => ({
    day: rawRow.day,
    organizationId: rawRow.organization_id,
    appSlug: rawRow.app_slug,
    feature: rawRow.feature,
    action: rawRow.action,
    provider: rawRow.provider,
    modelId: rawRow.model_id,
    usingCustomKey: rawRow.using_custom_key,
    calls: Number(rawRow.calls),
    inputTokens: Number(rawRow.input_tokens ?? 0),
    outputTokens: Number(rawRow.output_tokens ?? 0),
    totalTokens: Number(rawRow.total_tokens ?? 0),
    recordedCostBrl: Number(rawRow.recorded_cost_brl ?? 0),
    unpricedInputTokens: Number(rawRow.unpriced_input_tokens ?? 0),
    unpricedOutputTokens: Number(rawRow.unpriced_output_tokens ?? 0),
    unpricedCallsWithoutTokens: Number(rawRow.unpriced_calls_without_tokens ?? 0),
    revenueBrl: Number(rawRow.revenue_brl ?? 0),
  }));
}

interface RawPersonRow {
  person_id: string | null;
  feature: string | null;
  action: string;
  app_slug: string | null;
  provider: string | null;
  model_id: string | null;
  using_custom_key: boolean;
  calls: bigint;
  input_tokens: bigint | null;
  output_tokens: bigint | null;
  total_tokens: bigint | null;
  recorded_cost_brl: number | null;
  unpriced_input_tokens: bigint | null;
  unpriced_output_tokens: bigint | null;
}

/** Quem usou (usuário) ou onde (funil) dentro de uma empresa (RF-8). O filtro de app é aplicado aqui também. */
async function loadPeopleRows(
  dimension: "user_id" | "tracking_id",
  input: AiUsageDashboardInput,
  since: Date,
  until: Date,
  usdToBrlRate: number,
): Promise<Map<string | null, { calls: number; totalTokens: number; costBrl: number }>> {
  const dimensionColumn = Prisma.raw(dimension);
  const rawRows = await prisma.$queryRaw<RawPersonRow[]>`
    SELECT ${dimensionColumn} AS person_id, feature, action, app_slug, provider, model_id, using_custom_key,
      COUNT(*) AS calls,
      SUM(input_tokens) AS input_tokens,
      SUM(output_tokens) AS output_tokens,
      SUM(COALESCE(total_tokens, COALESCE(input_tokens, 0) + COALESCE(output_tokens, 0))) AS total_tokens,
      SUM(cost_brl)::float8 AS recorded_cost_brl,
      SUM(CASE WHEN cost_brl IS NULL AND NOT using_custom_key THEN input_tokens ELSE 0 END) AS unpriced_input_tokens,
      SUM(CASE WHEN cost_brl IS NULL AND NOT using_custom_key THEN output_tokens ELSE 0 END) AS unpriced_output_tokens
    FROM usage_event
    WHERE ${buildFilters(input, since, until)}
    GROUP BY 1, 2, 3, 4, 5, 6, 7
  `;
  const byPerson = new Map<string | null, { calls: number; totalTokens: number; costBrl: number }>();
  for (const rawRow of rawRows) {
    const groupRow: AiUsageGroupRow = {
      day: "",
      organizationId: input.organizationId ?? "",
      appSlug: rawRow.app_slug,
      feature: rawRow.feature,
      action: rawRow.action,
      provider: rawRow.provider,
      modelId: rawRow.model_id,
      usingCustomKey: rawRow.using_custom_key,
      calls: Number(rawRow.calls),
      inputTokens: Number(rawRow.input_tokens ?? 0),
      outputTokens: Number(rawRow.output_tokens ?? 0),
      totalTokens: Number(rawRow.total_tokens ?? 0),
      recordedCostBrl: Number(rawRow.recorded_cost_brl ?? 0),
      unpricedInputTokens: Number(rawRow.unpriced_input_tokens ?? 0),
      unpricedOutputTokens: Number(rawRow.unpriced_output_tokens ?? 0),
      unpricedCallsWithoutTokens: 0,
      revenueBrl: 0,
    };
    if (input.app && classifyUsageRow(groupRow).app !== input.app) continue;
    if (input.provider && (toKnownAiProvider(groupRow.provider, groupRow.modelId) ?? groupRow.provider) !== input.provider) continue;
    const entry = byPerson.get(rawRow.person_id) ?? { calls: 0, totalTokens: 0, costBrl: 0 };
    entry.calls += groupRow.calls;
    entry.totalTokens += groupRow.totalTokens;
    entry.costBrl += costOfUsageRow(groupRow, usdToBrlRate).costBrl;
    byPerson.set(rawRow.person_id, entry);
  }
  return byPerson;
}

function toPersonRows(
  byPerson: Map<string | null, { calls: number; totalTokens: number; costBrl: number }>,
  names: Map<string, string>,
  unknownLabel: string,
): AiUsagePersonRow[] {
  return [...byPerson.entries()]
    .map(([personId, usage]) => ({ id: personId, name: personId ? (names.get(personId) ?? "Removido") : unknownLabel, ...usage }))
    .sort((left, right) => right.totalTokens - left.totalTokens || right.costBrl - left.costBrl)
    .slice(0, MAX_PEOPLE_ROWS);
}

export async function loadAiUsageDashboard(input: AiUsageDashboardInput): Promise<AiUsageDashboard> {
  const { since, until } = resolvePeriod(input.fromDay, input.toDay);
  // Período que ainda não acabou (ex.: "Hoje") compara com o mesmo trecho do período anterior, não com ele inteiro.
  const elapsedMs = Math.max(Math.min(until.getTime(), Date.now()) - since.getTime(), 0);
  const previousSince = new Date(since.getTime() - (until.getTime() - since.getTime()));
  const previousUntil = new Date(previousSince.getTime() + elapsedMs);

  const [rows, previousRows, monetarySettings, organization] = await Promise.all([
    loadGroupRows(input, since, until),
    loadGroupRows(input, previousSince, previousUntil),
    getMonetarySettings(),
    input.organizationId ? prisma.organization.findUnique({ where: { id: input.organizationId }, select: { name: true } }) : null,
  ]);

  const filters = { granularity: input.granularity, appFilter: input.app, providerFilter: input.provider, usdToBrlRate: monetarySettings.usdToBrlRate };
  const current = aggregateAiUsage(rows, filters);
  const previous = aggregateAiUsage(previousRows, filters);

  const organizationIds = [...current.byOrganization.keys()];
  const organizations = organizationIds.length
    ? await prisma.organization.findMany({ where: { id: { in: organizationIds } }, select: { id: true, name: true } })
    : [];
  const organizationNames = new Map(organizations.map((organization) => [organization.id, organization.name]));

  let users: AiUsagePersonRow[] = [];
  let trackings: AiUsagePersonRow[] = [];
  if (input.organizationId) {
    const [usageByUser, usageByTracking] = await Promise.all([
      loadPeopleRows("user_id", input, since, until, monetarySettings.usdToBrlRate),
      loadPeopleRows("tracking_id", input, since, until, monetarySettings.usdToBrlRate),
    ]);
    const userIds = [...usageByUser.keys()].filter((userId): userId is string => Boolean(userId));
    const trackingIds = [...usageByTracking.keys()].filter((trackingId): trackingId is string => Boolean(trackingId));
    const [userRecords, trackingRecords] = await Promise.all([
      userIds.length ? prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, name: true } }) : [],
      trackingIds.length
        ? prisma.tracking.findMany({ where: { id: { in: trackingIds }, organizationId: input.organizationId }, select: { id: true, name: true } })
        : [],
    ]);
    users = toPersonRows(usageByUser, new Map(userRecords.map((user) => [user.id, user.name])), "Sistema (sem usuário)");
    trackings = toPersonRows(usageByTracking, new Map(trackingRecords.map((tracking) => [tracking.id, tracking.name])), "Fora de funil");
  }

  return {
    from: input.fromDay,
    to: input.toDay,
    granularity: input.granularity,
    usdToBrlRate: monetarySettings.usdToBrlRate,
    organizationName: organization?.name ?? null,
    totals: current.totals,
    previousTotals: previous.totals,
    series: current.series,
    apps: current.apps,
    functions: current.functions,
    models: current.models,
    organizations: [...current.byOrganization.entries()]
      .map(([organizationId, usage]) => ({
        organizationId,
        name: organizationNames.get(organizationId) ?? "Empresa removida",
        calls: usage.calls,
        totalTokens: usage.totalTokens,
        costBrl: usage.costBrl,
        revenueBrl: usage.revenueBrl,
        topApp: topAppOf(usage.tokensByApp),
      }))
      .sort((left, right) => right.totalTokens - left.totalTokens || right.costBrl - left.costBrl),
    users,
    trackings,
    availableApps: current.availableApps,
    availableProviders: current.availableProviders,
  };
}
