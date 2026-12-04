import { isEntryScopeRestricted, type PaymentEntryRules, type PaymentPermissionMatrix } from "./permissions";

// Quais abas do Financeiro a pessoa vê (spec 0165, RF-4). Espelha o que as rotas permitem: aba que daria 403 nem aparece.
export function listVisiblePaymentTabs(permissions: PaymentPermissionMatrix, rules: PaymentEntryRules): Set<string> {
  const isFullScope = !isEntryScopeRestricted(rules);
  const canSeeCompanyNumbers = isFullScope && permissions.dashboard.view;
  const canSeeEntries = permissions.entries.view;
  const visible = new Set<string>();
  if (canSeeCompanyNumbers) ["dashboard", "cashflow", "projection", "dre", "dro", "accounting"].forEach((tab) => visible.add(tab));
  if (canSeeEntries && rules.entryTypes.receivable) visible.add("receivables");
  if (canSeeEntries && rules.entryTypes.payable) visible.add("payables");
  if (canSeeEntries) visible.add("documents");
  if (canSeeEntries && isFullScope) ["charges", "reconciliation"].forEach((tab) => visible.add(tab));
  if (permissions.accounts.view && isFullScope) visible.add("accounts");
  if (permissions.contacts.view) visible.add("contacts");
  if (permissions.contacts.view && isFullScope) visible.add("contracts");
  return visible;
}
