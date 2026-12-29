// Conferência da spec 0200 (pastas de relatórios): leitor de números e regra de quem arquiva.
// Rodar: pnpm tsx scripts/insights-report-folders-qa-check.ts
import { availableMetricKeys, defaultMetricKey, readReportMetrics } from "../src/features/insights/lib/report-metrics";
import { canMoveReportToFolder } from "../src/features/insights/lib/report-folder-rules";

let failures = 0;
function check(name: string, condition: boolean) {
  console.log(`${condition ? "✔" : "✘"} ${name}`);
  if (!condition) failures += 1;
}

const trackingSnapshot = (won: number) => ({ summary: { totalLeads: 10, wonLeads: won, activeLeads: 4 } });
const formsSnapshot = { apps: { forms: { totalResponses: 7 } } };

check("CA-5 lê leads ganhos do snapshot", readReportMetrics(trackingSnapshot(3))["tracking:wonLeads"] === 3);
const trackingPoints = [1, 2, 3].map((won) => ({ metrics: readReportMetrics(trackingSnapshot(won)) }));
check("CA-5 leads ganhos disponível com 3 relatórios", availableMetricKeys(trackingPoints).includes("tracking:wonLeads"));

const formPoints = [formsSnapshot, formsSnapshot].map((snapshot) => ({ metrics: readReportMetrics(snapshot) }));
check("CA-6 pasta só de formulários não oferece Investido", !availableMetricKeys(formPoints).includes("integrations:metaSpend"));
check("CA-6 pasta só de formulários oferece respostas", availableMetricKeys(formPoints).includes("forms:totalResponses"));

check("CA-7 um relatório só não libera número nenhum", availableMetricKeys([trackingPoints[0]]).length === 0);

check("borda: snapshot vazio ou antigo não quebra", Object.keys(readReportMetrics({})).length === 0 && Object.keys(readReportMetrics(null)).length === 0);
check("borda: valor em texto vira número", readReportMetrics({ metaAds: { spend: "150.5" } })["integrations:metaSpend"] === 150.5);
check("borda: valor inválido fica de fora", readReportMetrics({ metaAds: { spend: "abc" } })["integrations:metaSpend"] === undefined);

check("borda: snapshot antigo com tracking em vez de summary", readReportMetrics({ tracking: { wonLeads: 2 } })["tracking:wonLeads"] === 2);
const mixedPoints = [
  { metrics: readReportMetrics({ summary: { totalLeads: 0 }, apps: { forms: { totalForms: 2 } } }) },
  { metrics: readReportMetrics({ summary: { totalLeads: 0 }, apps: { forms: { totalForms: 5 } } }) },
];
check("RF-7 abre no indicador que mudou, não na linha reta do zero", defaultMetricKey(mixedPoints, availableMetricKeys(mixedPoints)) === "forms:totalForms");
check("só oferece números dos apps marcados no relatório", readReportMetrics({ apps: { chat: { totalMessages: 9 }, forms: { totalForms: 2 } } }, ["forms"])["chat:totalMessages"] === undefined);
check("CA-2 autor arquiva em pasta própria", canMoveReportToFolder({ sessionUserId: "a", reportUserId: "a", folderUserId: "a" }));
check("CA-3 não arquiva relatório de colega", !canMoveReportToFolder({ sessionUserId: "a", reportUserId: "b", folderUserId: "a" }));
check("CA-1 não arquiva em pasta de outra pessoa", !canMoveReportToFolder({ sessionUserId: "a", reportUserId: "a", folderUserId: "b" }));
check("RF-3 autor tira da pasta", canMoveReportToFolder({ sessionUserId: "a", reportUserId: "a", folderUserId: null }));

console.log(failures === 0 ? "\nTudo certo." : `\n${failures} falharam.`);
process.exit(failures === 0 ? 0 : 1);
