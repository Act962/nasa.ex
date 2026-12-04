// Conferência do orçamento com custo e margem contra a spec 0161. Não há runner de testes
// no projeto (CLAUDE.md, regra 20): cada CA-n/CB-n vira uma asserção aqui.
//
//   pnpm tsx scripts/forge-quote-qa-check.ts

import {
  applyGeneralAdjustment,
  marginBpsFromPrice,
  priceFromCost,
  resolveDefaultMarginBps,
  summarizeQuote,
} from "../src/features/forge/lib/quote-margin";
import { parseCatalogSheet, parseSheetNumber } from "../src/features/forge/lib/parse-catalog-sheet";
import { applyFooterEdit, toQuoteLine, type EditableQuoteLine } from "../src/features/forge/components/quotes/quote-lines";
import { buildSubtasks, buildServiceOrderDocument, countItemsAfterService, planServiceOrderSync } from "../src/features/forge/lib/service-order";

let failures = 0;
function check(label: string, actual: unknown, expected: unknown) {
  const isEqual = JSON.stringify(actual) === JSON.stringify(expected);
  if (!isEqual) failures++;
  console.log(`${isEqual ? "✔" : "✘"} ${label}${isEqual ? "" : ` — esperado ${JSON.stringify(expected)}, veio ${JSON.stringify(actual)}`}`);
}

const kindMargins = { LABOR: 5000, MATERIAL: 3000, PART: 2500, SERVICE: 4000 };

// CA-3 — tubo inox R$ 300/m, margem 40%, 10 m.
{
  const unitPrice = priceFromCost(300, 4000);
  const summary = summarizeQuote([{ kind: "MATERIAL", quantity: 10, unitCost: 300, unitPrice }]);
  check("CA-3 preço sugerido", unitPrice, 420);
  check("CA-3 custo/preço/margem", [summary.cost, summary.price, summary.marginBps], [3000, 4200, 4000]);
}

// CA-4 — preço R$ 390 → margem 30%; margem 50% → preço R$ 450.
check("CA-4 margem pelo preço", marginBpsFromPrice(300, 390), 3000);
check("CA-4 preço pela margem", priceFromCost(300, 5000), 450);

// CA-5 — custo 10.000 / preço 14.000, ajuste geral −5%.
{
  const adjusted = applyGeneralAdjustment([14000], -5);
  const summary = summarizeQuote([{ kind: "SERVICE", quantity: 1, unitCost: 10000, unitPrice: adjusted[0] }]);
  check("CA-5 preço", summary.price, 13300);
  check("CA-5 margem", summary.marginBps, 3300);
}

// CA-11 — linha > produto > tipo.
check("CA-11 tipo", resolveDefaultMarginBps({ kind: "MATERIAL", kindMargins }), 3000);
check("CA-11 produto", resolveDefaultMarginBps({ kind: "MATERIAL", productMarginBps: 4500, kindMargins }), 4500);
check("CA-11 linha", resolveDefaultMarginBps({ kind: "MATERIAL", productMarginBps: 4500, lineMarginBps: 2000, kindMargins }), 2000);

// CA-12 — rodapé por tipo.
{
  const summary = summarizeQuote([
    { kind: "LABOR", quantity: 1, unitCost: 400, unitPrice: 600 },
    { kind: "LABOR", quantity: 1, unitCost: 600, unitPrice: 900 },
    { kind: "MATERIAL", quantity: 1, unitCost: 3000, unitPrice: 3900 },
  ]);
  const labor = summary.byKind.find((group) => group.kind === "LABOR");
  const material = summary.byKind.find((group) => group.kind === "MATERIAL");
  check("CA-12 mão de obra", [labor?.profit, labor?.marginBps], [500, 5000]);
  check("CA-12 material", [material?.profit, material?.marginBps], [900, 3000]);
  check("CA-12 total", [summary.cost, summary.price, summary.marginBps], [4000, 5400, 3500]);
}

// CB-1/CB-2 — sem custo ou custo zero: margem "—".
check("CB-1 sem custo", marginBpsFromPrice(null, 100), null);
check("CB-2 custo zero", marginBpsFromPrice(0, 100), null);
{
  const summary = summarizeQuote([
    { kind: "SERVICE", quantity: 1, unitCost: null, unitPrice: 500 },
    { kind: "MATERIAL", quantity: 1, unitCost: 100, unitPrice: 150 },
  ]);
  check("CB-1 linhas sem custo contadas", summary.linesWithoutCost, 1);
  check("CB-1 margem só das linhas com custo", summary.marginBps, 5000);
}

// CB-3 — preço abaixo do custo: margem negativa.
check("CB-3 margem negativa", marginBpsFromPrice(100, 80), -2000);

// CB-5 — desconto geral entra na margem total.
{
  const summary = summarizeQuote([{ kind: "SERVICE", quantity: 1, unitCost: 1000, unitPrice: 2000 }], { type: "PERCENTUAL", value: 10 });
  check("CB-5 preço com desconto", summary.price, 1800);
  check("CB-5 margem com desconto", summary.marginBps, 8000);
}

// CA-9 / CB-6 / CB-7 — planilha.
{
  const sheet = [
    "Nome;Código;Tipo;Unidade;Custo;Margem;Preço",
    "Tubo metalon 30x30;TM30;Material;barra;R$ 85,90;30%;",
    "Chapa galvanizada 2mm;CG2;material;chapa;1.234,56;;",
    "Bastão de solda;BS1;Material;kg;42.5;35;",
    "Soldador TIG;MO-TIG;Mão de obra;h;60;50;",
    "Item sem valor;SV;Material;un;;;",
    "Bastão de solda;BS1;Material;kg;44;35;",
  ].join("\n");
  const parsed = parseCatalogSheet(sheet);
  check("CA-9 linhas válidas", parsed.rows.length, 4);
  check("CA-9 erro da linha sem valor", parsed.errors.map((error) => error.line), [6]);
  check("CB-6 código repetido", parsed.repeatedSkus, ["BS1"]);
  check("CB-6 vale a última linha", parsed.rows.find((row) => row.sku === "BS1")?.costValue, 44);
  check("CB-7 formatos de número", [parseSheetNumber("1.234,56"), parseSheetNumber("1234.56"), parseSheetNumber("R$ 85,90"), parseSheetNumber("abc")], [1234.56, 1234.56, 85.9, "invalid"]);
  check("tipo mão de obra", parsed.rows.find((row) => row.sku === "MO-TIG")?.kind, "LABOR");
  check("margem 30% em bps", parsed.rows.find((row) => row.sku === "TM30")?.marginBps, 3000);
}

{
  const pasted = "Nome\tCusto\nArruela\t0,35";
  const parsed = parseCatalogSheet(pasted);
  check("colado do Excel (tabulação)", [parsed.rows[0]?.name, parsed.rows[0]?.costValue, parsed.rows[0]?.sku], ["Arruela", 0.35, "ARRUELA"]);
}

// Rodapé editável — caso do print: serviço com custo R$ 3.500 e preço R$ 4.150 (2 linhas).
{
  const baseLines: EditableQuoteLine[] = [
    { key: "a", productId: "p1", kind: "SERVICE", quantityText: "1", unitCostText: "2000", marginText: "", unitPriceText: "2400", description: "", dueDateKey: "" },
    { key: "b", productId: "p2", kind: "SERVICE", quantityText: "3", unitCostText: "500", marginText: "", unitPriceText: "583,33", description: "", dueDateKey: "" },
    { key: "c", productId: "p3", kind: "MATERIAL", quantityText: "2", unitCostText: "100", marginText: "", unitPriceText: "130", description: "", dueDateKey: "" },
  ];
  const summaryOf = (lines: EditableQuoteLine[]) => summarizeQuote(lines.map(toQuoteLine));
  const serviceOf = (lines: EditableQuoteLine[]) => summaryOf(lines).byKind.find((group) => group.kind === "SERVICE");
  check("rodapé: ponto de partida (serviço)", [serviceOf(baseLines)?.cost, serviceOf(baseLines)?.price], [3500, 4149.99]);
  check("rodapé: preço do serviço vira 5.000", serviceOf(applyFooterEdit(baseLines, "SERVICE", "price", 5000))?.price, 5000);
  check("rodapé: preço do serviço não mexe no material", summaryOf(applyFooterEdit(baseLines, "SERVICE", "price", 5000)).byKind.find((group) => group.kind === "MATERIAL")?.price, 260);
  check("rodapé: margem do serviço 30%", serviceOf(applyFooterEdit(baseLines, "SERVICE", "margin", 30))?.marginBps, 3000);
  check("rodapé: lucro do serviço R$ 1.000", serviceOf(applyFooterEdit(baseLines, "SERVICE", "profit", 1000))?.profit, 1000);
  const costEdited = serviceOf(applyFooterEdit(baseLines, "SERVICE", "cost", 4000));
  check("rodapé: custo do serviço 4.000 mantém a margem", [costEdited?.cost, Math.round((costEdited?.marginBps ?? 0) / 10)], [4000, 186]);
  check("rodapé: preço total 4.000", summaryOf(applyFooterEdit(baseLines, "ALL", "price", 4000)).price, 4000);
}

// ── Spec 0162: O.S. a partir do orçamento aprovado ──
{
  const day = (dateKey: string) => new Date(`${dateKey}T12:00:00-03:00`);
  const serviceDue = day("2026-12-15");
  const items = [
    { name: "Tubo inox", unit: "m", quantity: 40, dueDate: day("2026-12-10") },
    { name: "Soldador TIG", unit: "h", quantity: 60, dueDate: day("2026-12-12") },
    { name: "Laudo NR12", unit: "serv", quantity: 2, dueDate: null },
  ];
  const subtasks = buildSubtasks(items, serviceDue);
  check("CA-2 datas das subtarefas", subtasks.map((subtask) => subtask.finishDate.toISOString().slice(0, 10)), ["2026-12-10", "2026-12-12", "2026-12-15"]);
  check("CA-2 título da subtarefa", subtasks[0].title, "40 m · Tubo inox");
  check("CA-5 documento da conta", buildServiceOrderDocument(3), "Proposta 0003");
  check(
    "CA-5 valor com desconto de 5%",
    summarizeQuote([{ kind: "SERVICE", quantity: 1, unitCost: null, unitPrice: 43600 }], { type: "PERCENTUAL", value: 5 }).price,
    41420,
  );
  check("CB-6 item depois do serviço", countItemsAfterService([{ dueDate: day("2026-12-20") }, { dueDate: null }], serviceDue), 1);

  // CA-8 — 1 subtarefa concluída, 1 item novo e outro com prazo mudado.
  const existing = [
    { id: "s1", title: "40 m · Tubo inox", isDone: true, finishDate: day("2026-12-10") },
    { id: "s2", title: "60 h · Soldador TIG", isDone: false, finishDate: day("2026-12-12") },
    { id: "s3", title: "2 serv · Laudo NR12", isDone: false, finishDate: serviceDue },
  ];
  const changedItems = [
    { ...items[0], dueDate: day("2026-12-11") },
    { ...items[1], dueDate: day("2026-12-13") },
    items[2],
    { name: "Isolamento térmico", unit: "m²", quantity: 30, dueDate: null },
  ];
  const plan = planServiceOrderSync({ items: changedItems, subtasks: existing, serviceDueDate: serviceDue });
  check("CA-8 concluída fica igual", plan.toUpdate.some((subtask) => subtask.id === "s1"), false);
  check("CA-8 atualiza a aberta com prazo novo", plan.toUpdate.map((subtask) => subtask.id), ["s2"]);
  check("CA-8 cria só o item novo", plan.toCreate.map((subtask) => subtask.title), ["30 m² · Isolamento térmico"]);
}

if (failures > 0) {
  console.error(`\n${failures} conferência(s) falharam.`);
  process.exit(1);
}
console.log("\nTudo certo.");
