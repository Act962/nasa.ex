// QA da spec 0180: regra pura do checklist do card gerado pelo formulário.
import dayjs from "dayjs";
import { buildChecklistPlan } from "../src/features/form/lib/build-action-checklist";
import { buildResponseSummary, summaryToDescription } from "../src/features/form/lib/build-response-summary";
import {
  normalizeChecklist,
  resolveGenerateActionsConfig,
  type ChecklistItemTemplate,
} from "../src/features/form/lib/generate-actions-config";

let failures = 0;
function check(label: string, isOk: boolean, detail: unknown) {
  if (!isOk) failures++;
  console.log(`${isOk ? "✅" : "❌"} ${label}`, isOk ? "" : JSON.stringify(detail));
}

const jsonBlock = [
  { id: "row1", blockType: "RowLayout", childblocks: [
    { id: "bm", blockType: "RadioSelect", attributes: { label: "Enviou o convite da BM?", options: [{ value: "Vou enviar depois" }, { value: "Sim, já enviei" }] } },
    { id: "canais", blockType: "Checkbox", attributes: { label: "Por onde chegam", options: [{ id: "opt-w", label: "WhatsApp" }, { id: "opt-i", label: "Instagram" }] } },
    { id: "adAccount", blockType: "TextField", attributes: { label: "ID da conta de anúncio" } },
  ] },
  { id: "row2", blockType: "RowLayout", childblocks: [{ id: "secInsta", blockType: "PageBreak", attributes: { title: "Instagram" } }] },
  { id: "row3", blockType: "RowLayout", childblocks: [{ id: "secWhats", blockType: "PageBreak", attributes: { title: "WhatsApp" } }] },
];
const now = dayjs("2026-12-10T12:00:00");
const item = (partial: Partial<ChecklistItemTemplate> & { title: string }): ChecklistItemTemplate => ({
  id: partial.title, sectionId: null, condition: null, dueDate: null, responsibleIds: [], ...partial,
});
const titles = (plan: ReturnType<typeof buildChecklistPlan>) =>
  [...plan.ungrouped, ...plan.groups.flatMap((group) => group.items)].map((planned) => planned.title);
const plan = (checklist: ChecklistItemTemplate[], response: Record<string, unknown>) =>
  buildChecklistPlan({ checklist, jsonBlock, response, now });

const three = [item({ title: "A" }), item({ title: "B" }), item({ title: "C" })];
check("CA-1 três itens sem condição, na ordem", titles(plan(three, {})).join() === "A,B,C", plan(three, {}));

const bm = [item({ title: "Cobrar BM", condition: { blockId: "bm", operator: "equals", value: "Vou enviar depois" } })];
check("CA-2 equals casa", titles(plan(bm, { bm: { value: "Vou enviar depois" } })).length === 1, null);
check("CA-2 equals não casa outra opção", titles(plan(bm, { bm: { value: "Sim, já enviei" } })).length === 0, null);

const insta = [item({ title: "Insta", condition: { blockId: "canais", operator: "contains", value: "Instagram" } })];
check("CA-3 contains em Checkbox", titles(plan(insta, { canais: { value: "WhatsApp,Instagram" } })).length === 1, null);
check("CA-3 Checkbox real: ids em value, nomes em meta.labels", titles(plan(insta, { canais: { value: "opt-w,opt-i", meta: { ids: ["opt-w", "opt-i"], labels: ["WhatsApp", "Instagram"] } } })).length === 1, null);
check("CA-3 Checkbox só com ids usa os nomes das opções", titles(plan(insta, { canais: { value: "opt-i" } })).length === 1, null);
check("CA-3 Checkbox sem a opção não entra", titles(plan(insta, { canais: { value: "opt-w", meta: { labels: ["WhatsApp"] } } })).length === 0, null);

const filled = [item({ title: "F", condition: { blockId: "adAccount", operator: "filled", value: null } })];
const empty = [item({ title: "E", condition: { blockId: "adAccount", operator: "empty", value: null } })];
check("CA-4 filled com campo vazio não entra", titles(plan(filled, {})).length === 0, null);
check("CA-4 empty com campo vazio entra", titles(plan(empty, { adAccount: { value: "" } })).length === 1, null);

const due = plan([item({ title: "D", dueDate: { preset: "in_days", days: 3 } })], {}).ungrouped[0];
check("CA-5 prazo em 3 dias", dayjs(due.finishDate).format("YYYY-MM-DD HH:mm") === "2026-12-13 23:59", due);

const legacy = resolveGenerateActionsConfig({ enabled: true, template: { title: [], attachFormIds: [] } });
check("CA-7 config antiga vira checklist vazio", legacy.template?.checklist.length === 0, legacy);

check("CA-8 nenhum item passa", titles(plan(bm, {})).length === 0, null);

const orphanCondition = [
  item({ title: "x1", condition: { blockId: "apagada", operator: "filled", value: null } }),
  item({ title: "x2", condition: { blockId: "apagada", operator: "empty", value: null } }),
  item({ title: "x3", condition: { blockId: "apagada", operator: "equals", value: "a" } }),
];
check("CA-9 pergunta apagada vale como vazia", titles(plan(orphanCondition, {})).join() === "x2", plan(orphanCondition, {}));

const sectioned = plan([
  item({ title: "W", sectionId: "secWhats" }),
  item({ title: "Geral" }),
  item({ title: "I", sectionId: "secInsta" }),
], {});
check(
  "CA-10 geral no topo e blocos na ordem do formulário",
  sectioned.ungrouped.map((planned) => planned.title).join() === "Geral" &&
    sectioned.groups.map((group) => `${group.title}:${group.items[0].title}`).join() === "Instagram:I,WhatsApp:W",
  sectioned,
);

const missingSection = plan([item({ title: "S", sectionId: "secApagada" })], {});
check("CA-11 seção apagada vira geral", missingSection.ungrouped.length === 1 && missingSection.groups.length === 0, missingSection);

const noMatchSection = plan([item({ title: "S", sectionId: "secInsta", condition: bm[0].condition })], {});
check("CB-9 seção sem item não gera bloco", noMatchSection.groups.length === 0, noMatchSection);

const normalized = normalizeChecklist([
  { id: "1", title: "  " },
  { id: "2", title: "ok", condition: { blockId: "bm", operator: "xpto" } },
  { id: "3", title: "sem valor", condition: { blockId: "bm", operator: "equals" } },
  { id: "4", title: "resp", responsibleIds: ["a", "b", "c", "d", "e", "f", "a"] },
], { dropUntitled: true });
check("Rascunho sem título fica na tela", normalizeChecklist([{ id: "r", title: "" }]).length === 1, null);
check("Rascunho sem título não vai para o card", titles(plan([item({ title: "" })], {})).length === 0, null);
check(
  "RF-7 normaliza: sem título e operador inválido saem; sem valor fica; 5 responsáveis",
  normalized.map((entry) => entry.id).join() === "3,4" && normalized[1].responsibleIds.length === 5,
  normalized,
);
check("RF-7 limita a 50 itens", normalizeChecklist(Array.from({ length: 60 }, (_, index) => ({ id: `i${index}`, title: "t" }))).length === 50, null);

// Fase 3: prazo "depois de outra tarefa".
const dayOf = (planned: ReturnType<typeof plan>, title: string) => {
  const found = [...planned.ungrouped, ...planned.groups.flatMap((group) => group.items)].find((entry) => entry.title === title);
  return found?.finishDate ? dayjs(found.finishDate).format("YYYY-MM-DD") : null;
};
const chain = plan([
  item({ id: "conv", title: "Convite BM", dueDate: { preset: "in_days", days: 2 } }),
  item({ id: "api", title: "API oficial", dueDate: { preset: "after_item", itemId: "conv", days: 3 } }),
  item({ id: "treino", title: "Treinamento", dueDate: { preset: "after_item", itemId: "api", days: 1 } }),
], {});
check("F3-1 prazo depois de outra tarefa soma os dias", dayOf(chain, "API oficial") === "2026-12-15", chain);
check("F3-2 cadeia de prazos em sequência", dayOf(chain, "Treinamento") === "2026-12-16", chain);
const baseOut = plan([
  item({ id: "conv", title: "Convite BM", condition: bm[0].condition, dueDate: { preset: "in_days", days: 2 } }),
  item({ id: "api", title: "API oficial", dueDate: { preset: "after_item", itemId: "conv", days: 3 } }),
], {});
check("F3-3 tarefa de referência fora do card conta do envio", dayOf(baseOut, "API oficial") === "2026-12-13", baseOut);
const noBaseDue = plan([
  item({ id: "conv", title: "Convite BM" }),
  item({ id: "api", title: "API oficial", dueDate: { preset: "after_item", itemId: "conv", days: 3 } }),
], {});
check("F3-4 referência sem prazo conta do envio", dayOf(noBaseDue, "API oficial") === "2026-12-13", noBaseDue);
const loop = plan([
  item({ id: "x", title: "X", dueDate: { preset: "after_item", itemId: "y", days: 1 } }),
  item({ id: "y", title: "Y", dueDate: { preset: "after_item", itemId: "x", days: 1 } }),
], {});
check("F3-5 referência circular não trava", dayOf(loop, "X") !== null && dayOf(loop, "Y") !== null, loop);
const afterNormalized = normalizeChecklist([
  { id: "a", title: "A", dueDate: { preset: "after_item", itemId: "b", days: 2 } },
  { id: "b", title: "B", dueDate: { preset: "after_item", days: 2 } },
]);
check(
  "F3-6 normaliza after_item: sem tarefa de referência vira sem prazo",
  afterNormalized[0].dueDate?.preset === "after_item" && afterNormalized[1].dueDate === null,
  afterNormalized,
);

// Fase 2: resumo da resposta na descrição.
const summaryBlocks = [
  ...jsonBlock,
  { id: "row4", blockType: "RowLayout", childblocks: [
    { id: "senha", blockType: "TextField", attributes: { label: "Senha do Instagram", required: true } },
    { id: "cnpj", blockType: "TextField", attributes: { label: "CNPJ", required: true } },
  ] },
];
const summary = buildResponseSummary({
  fieldIds: ["cnpj", "senha", "canais", "adAccount"],
  jsonBlock: summaryBlocks,
  response: { cnpj: { value: "12.345" }, senha: { value: "segredo" }, canais: { value: "opt-w,opt-i" }, adAccount: { value: "" } },
});
check(
  "F2-1 resumo na ordem escolhida, opções pelo nome, vazio fora",
  summary.map((row) => `${row.label}=${row.answer}`).join("|") === "CNPJ=12.345|Por onde chegam=WhatsApp, Instagram",
  summary,
);
check("F2-2 senha nunca vai para o card", !JSON.stringify(summary).includes("segredo"), summary);
const descriptionJson = summaryToDescription([{ label: "Nome", answer: "**negrito** # título" }]);
check(
  "F2-3 texto do cliente não vira formatação",
  !!descriptionJson && descriptionJson.includes('"text":"**negrito** # título"') && !descriptionJson.includes('"marks":[{"type":"bold"}]},{"type":"text","text":"negrito'),
  descriptionJson,
);
check("F2-4 sem perguntas escolhidas, sem descrição", summaryToDescription([]) === null, null);

if (failures > 0) {
  console.log(`\n${failures} falha(s)`);
  process.exit(1);
}
console.log("\nTudo certo.");
