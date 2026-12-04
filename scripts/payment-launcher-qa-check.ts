// Conferência das regras do perfil Lançador contra a spec 0165. Sem runner de testes (CLAUDE.md, regra 20).
//
//   pnpm tsx scripts/payment-launcher-qa-check.ts

import {
  ROLE_DEFAULTS,
  buildLauncherOverride,
  isEntryScopeRestricted,
  isEntryTypeAllowed,
  resolveEffectivePermissions,
  resolveEntryRules,
} from "../src/features/payment/lib/permissions";
import { listVisiblePaymentTabs } from "../src/features/payment/lib/tab-visibility";

let failures = 0;
function check(label: string, actual: unknown, expected: unknown) {
  const isEqual = JSON.stringify(actual) === JSON.stringify(expected);
  if (!isEqual) failures++;
  console.log(`${isEqual ? "✔" : "✘"} ${label}${isEqual ? "" : ` — esperado ${JSON.stringify(expected)}, veio ${JSON.stringify(actual)}`}`);
}

// CA-10 / RNF-3 — quem já existia continua igual: sem chave nova, vê tudo, lança os dois tipos e dá baixa.
const legacyOverride = { dashboard: { view: false, create: false, edit: false, delete: false } };
check("CA-10 regras padrão sem ajuste", resolveEntryRules(null), { entryScope: "ALL", entryTypes: { receivable: true, payable: true }, canSettle: true });
check("CA-10 regras padrão com ajuste antigo", resolveEntryRules(legacyOverride), { entryScope: "ALL", entryTypes: { receivable: true, payable: true }, canSettle: true });
check("CA-10 matriz antiga intacta", resolveEffectivePermissions("EDITOR", legacyOverride).entries, ROLE_DEFAULTS.EDITOR.entries);
check("CA-10 sem restrição", isEntryScopeRestricted(resolveEntryRules(null)), false);

// RF-5 — perfil Lançador só de despesas.
const launcher = buildLauncherOverride({ receivable: false, payable: true });
const launcherRules = resolveEntryRules(launcher);
const launcherMatrix = resolveEffectivePermissions("EDITOR", launcher);
check("RF-5 escopo só os dele", launcherRules.entryScope, "OWN");
check("RF-5 não dá baixa", launcherRules.canSettle, false);
check("RF-5 sem painel", launcherMatrix.dashboard.view, false);
check("RF-5 sem contas", launcherMatrix.accounts.view, false);
check("RF-5 lança", launcherMatrix.entries.create, true);
check("RF-5 é restrito", isEntryScopeRestricted(launcherRules), true);

// CA-3 — só despesas: receita recusada.
check("CA-3 despesa permitida", isEntryTypeAllowed(launcherRules, "PAYABLE"), true);
check("CA-3 receita recusada", isEntryTypeAllowed(launcherRules, "RECEIVABLE"), false);

// CA-1 — abas do Lançador: só Despesa, Documentos e Contatos.
check("CA-1 abas do Lançador", [...listVisiblePaymentTabs(launcherMatrix, launcherRules)].sort(), ["contacts", "documents", "payables"]);
check("CA-1 dono vê o painel", listVisiblePaymentTabs(ROLE_DEFAULTS.OWNER, resolveEntryRules(null)).has("dashboard"), true);

// Escopo "todos" com um tipo só também é restrito (não vê totais da empresa).
check("Tipo único é restrito", isEntryScopeRestricted(resolveEntryRules({ entryTypes: { receivable: true, payable: false } })), true);

if (failures > 0) {
  console.error(`\n${failures} conferência(s) falharam.`);
  process.exit(1);
}
console.log("\nTudo certo.");
