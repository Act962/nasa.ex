/**
 * Verificação da spec 0155 (dashboard "Uso de IA" do Admin): agregação pura e validação do período.
 *
 *   pnpm tsx --require ./scripts/_setup-server-only.cjs scripts/verify-ai-usage-dashboard.ts
 */

import { aggregateAiUsage, weekStartOf, type AiUsageGroupRow } from "../src/features/ai-credits/lib/aggregate-ai-usage";
import { InvalidAiUsagePeriodError, resolvePeriod } from "../src/features/ai-credits/server/load-ai-usage-dashboard";

let failures = 0;

function check(name: string, passed: boolean, detail: string) {
  if (!passed) failures += 1;
  console.log(`[${passed ? "PASS" : "FAIL"}] ${name} — ${detail}`);
}

function groupRow(overrides: Partial<AiUsageGroupRow>): AiUsageGroupRow {
  return {
    day: "2026-11-24",
    organizationId: "org-a",
    appSlug: "astro",
    feature: "astro.orchestrator",
    action: "astro_tokens",
    provider: "openai",
    modelId: "gpt-4o-mini",
    usingCustomKey: false,
    calls: 1,
    inputTokens: 800,
    outputTokens: 200,
    totalTokens: 1000,
    recordedCostBrl: 0.5,
    unpricedInputTokens: 0,
    unpricedOutputTokens: 0,
    unpricedCallsWithoutTokens: 0,
    revenueBrl: 1,
    ...overrides,
  };
}

const rows: AiUsageGroupRow[] = [
  groupRow({}),
  groupRow({ organizationId: "org-b", day: "2026-11-25", totalTokens: 3000, inputTokens: 2000, outputTokens: 1000, recordedCostBrl: 1 }),
  groupRow({ organizationId: "org-b", feature: "tracking-chat-ai.agent", action: "chat_ai_message", appSlug: "nasachat", day: "2026-11-30" }),
  groupRow({ organizationId: "org-c", usingCustomKey: true, recordedCostBrl: 0, revenueBrl: 0, provider: "anthropic", modelId: "claude-haiku-4-5" }),
  groupRow({ organizationId: "org-c", feature: "funcao.desconhecida", action: "acao_desconhecida", appSlug: "novo-app", recordedCostBrl: 0, unpricedInputTokens: 0, unpricedOutputTokens: 0, unpricedCallsWithoutTokens: 1, totalTokens: 0, inputTokens: 0, outputTokens: 0 }),
];

const aggregated = aggregateAiUsage(rows, { granularity: "day" });
const organizationTokenSum = [...aggregated.byOrganization.values()].reduce((sum, usage) => sum + usage.totalTokens, 0);
check("CA-1", organizationTokenSum === aggregated.totals.totalTokens, `soma das empresas ${organizationTokenSum} = total ${aggregated.totals.totalTokens}`);

const ownKeyModel = aggregated.models.find((model) => model.keySource === "organization");
check("CA-3", Boolean(ownKeyModel && ownKeyModel.costBrl > 0), `chave da empresa com custo estimado ${ownKeyModel?.costBrl.toFixed(4)}`);
check("CA-3b", aggregated.totals.platformCostBrl < aggregated.totals.costBrl, "custo da plataforma não inclui o da chave da empresa");

const unknownFunction = aggregated.functions.find((functionRow) => functionRow.key === "raw:funcao.desconhecida");
check("CB-1", unknownFunction?.app === "novo-app", `fora do cadastro aparece no app do app_slug (${unknownFunction?.app})`);
check("CB-2", aggregated.totals.hasUnpricedUsage, "uso sem preço marca o custo como parcial");

const filtered = aggregateAiUsage(rows, { granularity: "day", appFilter: "Atendimento" });
check("Filtro de app", filtered.totals.calls === 1 && filtered.availableApps.length === aggregated.availableApps.length, `app filtrado: ${filtered.totals.calls} chamada; opções intactas`);

const weekly = aggregateAiUsage(rows, { granularity: "week" });
check("Semana", weekStartOf("2026-11-30") === "2026-11-30" && weekStartOf("2026-11-29") === "2026-11-23" && weekly.series.length === 2, `semanas: ${weekly.series.map((point) => point.bucket).join(", ")}`);

let isLongPeriodRejected = false;
try {
  resolvePeriod("2025-01-01", "2026-11-30");
} catch (periodError) {
  isLongPeriodRejected = periodError instanceof InvalidAiUsagePeriodError;
}
let isInvertedPeriodRejected = false;
try {
  resolvePeriod("2026-11-30", "2026-11-01");
} catch (periodError) {
  isInvertedPeriodRejected = periodError instanceof InvalidAiUsagePeriodError;
}
const oneDay = resolvePeriod("2026-11-30", "2026-11-30");
check("CA-4", isLongPeriodRejected && isInvertedPeriodRejected, "período acima de 366 dias e período invertido são recusados");
check("Fuso", oneDay.since.toISOString() === "2026-11-30T03:00:00.000Z" && oneDay.lengthMs === 86_400_000, `um dia = ${oneDay.since.toISOString()} por 24 h`);

console.log(failures === 0 ? "\nTudo certo." : `\n${failures} verificação(ões) falharam.`);
process.exit(failures === 0 ? 0 : 1);
