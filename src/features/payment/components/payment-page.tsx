"use client";

import { useRegisterOrbitDock } from "@/components/orbit-dock/orbit-dock-store";
import { useCallback, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { toast } from "sonner";
import { StarsWidget } from "@/features/stars";
import { SpacePointWidget } from "@/features/space-point";
import { PaymentDashboard } from "./dashboard/payment-dashboard";
import { EntriesTable } from "./entries/entries-table";
import { CashflowTab } from "./cashflow/cashflow-tab";
import { ReconciliationTab } from "./reconciliation/reconciliation-tab";
import { ContactsTab } from "./contacts/contacts-tab";
import { ContractsTab } from "./contracts/contracts-tab";
import { DocumentsTab } from "./attachments/documents-tab";
import { ChargesTab } from "./charges/charges-tab";
import { ProjectionTab } from "./projection/projection-tab";
import { AccountsTab } from "./accounts/accounts-tab";
import { DreTab } from "./reports/dre-tab";
import { DroTab } from "./reports/dro-tab";
import { PaymentSettings } from "./settings/payment-settings";
import { HeaderTracking } from "@/features/leads/components/header-tracking";
import { ASTRO_COMMAND_EXAMPLES } from "@/features/astro-commander/lib/command-examples";
import { ApprovalsTab } from "./approvals/approvals-tab";
import { GovernanceSettingsTab } from "./governance/governance-settings-tab";
import { AccountingTab } from "@/features/accounting/components/accounting-tab";
import { NerpFinancialToggle } from "./governance/nerp-financial-toggle";
import {
  usePendingApprovals,
  useCanApprovePayments,
} from "../hooks/use-payment-approvals";
import { useExportPaymentEntries, useMyPaymentAccess, useVisiblePaymentTabs } from "../hooks/use-payment";
import { buildEntriesCsv, downloadCsv } from "../lib/export-entries";
import { PaymentFilterBar } from "./shared/payment-filter-bar";
import { usePaymentTabStore } from "@/features/payment/store/use-payment-tab-store";
import { usePaymentFiltersStore } from "../store/use-payment-filters-store";
import {
  PaymentMobileMenu,
  type PaymentTabItem,
} from "./payment-mobile-menu";
import {
  PaymentTabsBar,
  PaymentSubTabs,
  type PaymentTab,
} from "./payment-tabs-bar";
import {
  ArrowLeft,
  Settings,
  LayoutDashboard,
  ArrowUpFromLine,
  ArrowDownToLine,
  TrendingUp,
  ArrowLeftRight,
  Landmark,
  Users,
  Paperclip,
  CalendarDays,
  FileText,
  Factory,
  Scale,
  BellRing,
} from "lucide-react";
import { AppReportButton } from "@/features/insights/components/app-report-button";

/**
 * Projeção, DRE e DRO moram dentro do Fluxo de Caixa: os quatro respondem à
 * mesma pergunta — como o dinheiro se comporta ao longo do tempo. Contratos e
 * Aprovações saíram para as Configurações, que é onde mora o que se ajusta de
 * vez em quando.
 */
const MAIN_TABS: PaymentTab[] = [
  { value: "dashboard", label: "Painel", icon: LayoutDashboard },
  { value: "receivables", label: "Receita", icon: ArrowUpFromLine },
  { value: "payables", label: "Despesa", icon: ArrowDownToLine },
  { value: "charges", label: "Cobranças", icon: BellRing },
  { value: "cashflow", label: "Fluxo de Caixa", icon: TrendingUp, hasChildren: true },
  { value: "reconciliation", label: "Conciliação", icon: ArrowLeftRight },
  { value: "accounts", label: "Contas", icon: Landmark },
  { value: "contacts", label: "Contatos", icon: Users },
  { value: "documents", label: "Documentos", icon: Paperclip },
  { value: "accounting", label: "Contábil", icon: Scale },
];

const CASHFLOW_VIEWS = [
  { value: "cashflow", label: "Diário", icon: CalendarDays },
  { value: "projection", label: "Projeção", icon: TrendingUp },
  { value: "dre", label: "DRE", icon: FileText },
  { value: "dro", label: "DRO", icon: Factory },
] as const;

const CASHFLOW_VIEW_VALUES = new Set<string>(CASHFLOW_VIEWS.map((view) => view.value));

/** O menu do mobile continua plano: submenu em tela pequena esconde demais. */
const MOBILE_TABS: PaymentTabItem[] = [
  { value: "dashboard", label: "Painel", emoji: "📊" },
  { value: "receivables", label: "Receita", emoji: "💚" },
  { value: "payables", label: "Despesa", emoji: "🔴" },
  { value: "charges", label: "Cobranças", emoji: "🔔" },
  { value: "cashflow", label: "Fluxo de Caixa", emoji: "📈" },
  { value: "projection", label: "Projeção", emoji: "🔭" },
  { value: "dre", label: "DRE", emoji: "📄" },
  { value: "dro", label: "DRO", emoji: "🏭" },
  { value: "reconciliation", label: "Conciliação", emoji: "🔁" },
  { value: "accounts", label: "Contas", emoji: "🏦" },
  { value: "contacts", label: "Contatos", emoji: "👥" },
  { value: "contracts", label: "Contratos Ativos", emoji: "📝" },
  { value: "documents", label: "Documentos", emoji: "📎" },
  { value: "accounting", label: "Contábil", emoji: "⚖️" },
];

// Abas cujo conteúdo responde ao período e/ou às categorias. A Projeção entra
// só pela categoria: ela tem horizonte próprio (3/6/12 meses).
const FILTERED_TABS = new Set([
  "dashboard",
  "receivables",
  "charges",
  "payables",
  "cashflow",
  "projection",
  "dre",
  "dro",
]);

export function PaymentPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [settingsOpen, setSettingsOpen] = useState(false);
  // Controlada pra que "Ver todas" no painel possa saltar direto pra aba certa.
  const [activeTab, setActiveTabState] = useState(
    () => searchParams.get("tab") ?? "dashboard",
  );

  // A aba vai pra URL (`?tab=`) e pro store: o Astro lê o contexto da rota, e
  // sabendo que o usuário está em Documentos ou em Conciliação responde sobre
  // o que está na tela em vez de perguntar (spec 0014).
  const publishTab = usePaymentTabStore((state) => state.setActiveTab);

  const setActiveTab = useCallback(
    (tab: string) => {
      setActiveTabState(tab);
      const params = new URLSearchParams(searchParams.toString());
      if (tab === "dashboard") params.delete("tab");
      else params.set("tab", tab);
      const query = params.toString();
      router.replace(query ? `/payment?${query}` : "/payment", { scroll: false });
    },
    [router, searchParams],
  );

  // Abas que a pessoa pode ver (spec 0165): enquanto carrega, mostra todas; aba proibida na URL cai na primeira permitida.
  const visibleTabs = useVisiblePaymentTabs();
  const myPaymentAccess = useMyPaymentAccess();
  const canOpenSettings = (myPaymentAccess.data?.effective as { settings?: { view?: boolean } } | null | undefined)?.settings?.view ?? true;
  const isTabVisible = (tab: string) => !visibleTabs || visibleTabs.has(tab) || tab === "approvals";
  const firstVisibleTab = MOBILE_TABS.find((tab) => isTabVisible(tab.value))?.value ?? "receivables";
  const shownTab = isTabVisible(activeTab) ? activeTab : firstVisibleTab;

  // No celular as quatro abas do dia a dia ficam no dock em órbita; as demais seguem na barra.
  // O dock posiciona por índice (dois de cada lado): se alguma das quatro está oculta, fica a navegação padrão.
  const dockTabs = ["dashboard", "receivables", "payables", "cashflow"];
  const areAllDockTabsVisible = dockTabs.every(isTabVisible);
  useRegisterOrbitDock(
    areAllDockTabsVisible
      ? {
          leftItems: [
            { label: "Painel", icon: <LayoutDashboard />, onSelect: () => setActiveTab("dashboard"), isActive: shownTab === "dashboard" },
            { label: "Receita", icon: <ArrowUpFromLine />, onSelect: () => setActiveTab("receivables"), isActive: shownTab === "receivables" },
          ],
          rightItems: [
            { label: "Despesa", icon: <ArrowDownToLine />, onSelect: () => setActiveTab("payables"), isActive: shownTab === "payables" },
            { label: "Fluxo", icon: <TrendingUp />, onSelect: () => setActiveTab("cashflow"), isActive: shownTab === "cashflow" },
          ],
        }
      : null,
  );

  // Alguém abriu /payment?tab=documentos numa nova navegação (link do Astro).
  useEffect(() => {
    const tabFromUrl = searchParams.get("tab") ?? "dashboard";
    setActiveTabState((current) => (current === tabFromUrl ? current : tabFromUrl));
  }, [searchParams]);

  useEffect(() => {
    publishTab(shownTab);
    return () => publishTab(null);
  }, [shownTab, publishTab]);
  // O período agora mora no store compartilhado (uma barra para todas as
  // abas); aqui só é lido para o "Exportar", que existe na toolbar do painel
  // e no menu sanduíche do mobile.
  const period = usePaymentFiltersStore((state) => state.period);
  const categoryIds = usePaymentFiltersStore((state) => state.categoryIds);
  // Badge de pendências da aba Aprovações — só pra users com canApprove.
  const canApproveQuery = useCanApprovePayments();
  const pendingApprovals = usePendingApprovals();
  const showApprovalsTab = canApproveQuery.data?.canApprove ?? false;
  const pendingCount = pendingApprovals.data?.count ?? 0;

  const exportEntries = useExportPaymentEntries();

  const tabs: PaymentTabItem[] = showApprovalsTab
    ? [
        ...MOBILE_TABS.filter((tab) => isTabVisible(tab.value)),
        {
          value: "approvals",
          label: "Aprovações",
          emoji: "🛡️",
          badgeCount: pendingCount,
        },
      ]
    : MOBILE_TABS.filter((tab) => isTabVisible(tab.value));

  // Quando a aba ativa é uma sub-visão, a barra principal destaca o pai.
  const activeMainTab = CASHFLOW_VIEW_VALUES.has(shownTab) ? "cashflow" : shownTab;

  const activeTabLabel =
    tabs.find((tab) => tab.value === shownTab)?.label ?? "Painel";

  async function handleExport() {
    try {
      const result = await exportEntries.mutateAsync({
        dateFrom: period.from,
        dateTo: period.to,
        ...(categoryIds.length > 0 ? { categoryIds } : {}),
      });
      if (result.entries.length === 0) {
        toast.info("Nenhum lançamento no período selecionado.");
        return;
      }
      const stamp = new Date().toISOString().slice(0, 10);
      downloadCsv(
        `painel-financeiro-${stamp}.csv`,
        buildEntriesCsv(result.entries),
      );
      toast.success(`${result.entries.length} lançamentos exportados.`);
    } catch {
      toast.error("Não foi possível exportar os lançamentos.");
    }
  }

  return (
    <div className="h-full w-full min-w-0 flex flex-col">
      {/* Header */}
      <HeaderTracking
        title="Payment"
        astroCommand={{
          examples: shownTab === "accounting" ? ASTRO_COMMAND_EXAMPLES.accounting : ASTRO_COMMAND_EXAMPLES.payment,
        }}
      />
      {/* No mobile o título do módulo é redundante com o header do app — no
          lugar dele fica a aba atual e o menu sanduíche. */}
      <div className="flex items-center justify-between px-4 sm:px-6 pt-2 sm:pt-6 pb-2 sm:pb-4 shrink-0">
        <div className="flex min-w-0 items-center gap-2">
          <span className="truncate text-sm font-semibold sm:hidden">
            {activeTabLabel}
          </span>
          <div className="hidden sm:flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-info flex items-center justify-center shadow-sm">
              <Landmark className="size-5 text-white" />
            </div>
            <div>
              <h1 className="text-lg font-black tracking-tight leading-tight">
                PAYMENT
              </h1>
              <p className="text-xs text-muted-foreground">
                Gestão financeira completa
              </p>
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <PaymentMobileMenu
            className="sm:hidden"
            tabs={tabs}
            activeTab={shownTab}
            onSelectTab={(value) => {
              // No mobile as duas continuam listadas, mas abrem o painel de
              // configurações, que é onde passaram a morar.
              if (value === "contracts" || value === "approvals") {
                setSettingsOpen(true);
                return;
              }
              setActiveTab(value);
            }}
            onOpenSettings={canOpenSettings || showApprovalsTab ? () => setSettingsOpen(true) : undefined}
            onExport={handleExport}
            isExporting={exportEntries.isPending}
          />
        </div>
      </div>

      {/* Tabs */}
      <Tabs
        value={shownTab}
        onValueChange={setActiveTab}
        className="flex-1 flex flex-col min-h-0"
      >
        {/* No mobile a navegação vive no menu sanduíche do header. */}
        <div className="hidden sm:block px-4 sm:px-6 pt-4 shrink-0 w-full">
          <PaymentTabsBar
            tabs={MAIN_TABS.filter((tab) => isTabVisible(tab.value))}
            activeTab={activeMainTab}
            onSelect={setActiveTab}
            onOpenSettings={canOpenSettings || showApprovalsTab ? () => setSettingsOpen(true) : undefined}
            settingsBadge={showApprovalsTab ? pendingCount : 0}
          />

          {CASHFLOW_VIEW_VALUES.has(shownTab) && (
            <div className="mt-3">
              <PaymentSubTabs
                views={CASHFLOW_VIEWS.filter((view) => isTabVisible(view.value))}
                activeView={shownTab}
                onSelect={setActiveTab}
              />
            </div>
          )}
        </div>

        {/* Barra única de filtros: mesma posição em toda aba que filtra por
            período/categoria. Abas que não filtram (Contas, Contatos,
            Contratos, Documentos, Aprovações) ficam de fora — controle inerte
            confunde mais do que ajuda. */}
        {FILTERED_TABS.has(shownTab) && (
          <PaymentFilterBar showPeriod={shownTab !== "projection"} />
        )}

        <div className="flex-1 overflow-y-auto">
          <TabsContent value="dashboard" className="px-4 sm:px-6 py-5 sm:py-6 mt-0">
            <PaymentDashboard
              onExport={handleExport}
              isExporting={exportEntries.isPending}
              onNavigateTab={setActiveTab}
              onOpenSettings={() => setSettingsOpen(true)}
            />
          </TabsContent>
          <TabsContent value="receivables" className="px-4 sm:px-6 py-5 sm:py-6 mt-0">
            <EntriesTable type="RECEIVABLE" />
          </TabsContent>
          <TabsContent value="charges" className="px-4 sm:px-6 py-5 sm:py-6 mt-0">
            <ChargesTab />
          </TabsContent>
          <TabsContent value="payables" className="px-4 sm:px-6 py-5 sm:py-6 mt-0">
            <EntriesTable type="PAYABLE" />
          </TabsContent>
          <TabsContent value="cashflow" className="px-4 sm:px-6 py-5 sm:py-6 mt-0">
            <CashflowTab />
          </TabsContent>
          <TabsContent value="reconciliation" className="px-4 sm:px-6 py-5 sm:py-6 mt-0">
            <ReconciliationTab />
          </TabsContent>
          <TabsContent value="projection" className="px-4 sm:px-6 py-5 sm:py-6 mt-0">
            <ProjectionTab />
          </TabsContent>
          <TabsContent value="dre" className="px-4 sm:px-6 py-5 sm:py-6 mt-0">
            <DreTab />
          </TabsContent>
          <TabsContent value="dro" className="px-4 sm:px-6 py-5 sm:py-6 mt-0">
            <DroTab />
          </TabsContent>
          <TabsContent value="accounts" className="px-4 sm:px-6 py-5 sm:py-6 mt-0">
            <AccountsTab />
          </TabsContent>
          <TabsContent value="contacts" className="px-4 sm:px-6 py-5 sm:py-6 mt-0">
            <ContactsTab />
          </TabsContent>
          <TabsContent value="documents" className="px-4 sm:px-6 py-5 sm:py-6 mt-0">
            <DocumentsTab />
          </TabsContent>
          <TabsContent value="accounting" className="px-4 sm:px-6 py-5 sm:py-6 mt-0">
            <AccountingTab />
          </TabsContent>
        </div>
      </Tabs>

      {/* Settings Sheet */}
      <Sheet open={settingsOpen} onOpenChange={setSettingsOpen}>
        <SheetContent
          side="right"
          className="w-full sm:max-w-lg overflow-y-auto p-0"
        >
          <SheetHeader className="px-4 sm:px-6 pt-4 sm:pt-6 pb-4 sticky top-0 bg-background z-20">
            <div className="flex items-center gap-2">
              <SheetClose asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-8 shrink-0 -ml-1"
                  aria-label="Voltar"
                  title="Voltar"
                >
                  <ArrowLeft className="size-4" />
                </Button>
              </SheetClose>
              <SheetTitle className="flex min-w-0 items-center gap-2">
                <Settings className="size-4 shrink-0" />
                <span className="truncate">Configurações do Payment</span>
              </SheetTitle>
              <AppReportButton appModule="payment" className="ml-auto" />
            </div>
          </SheetHeader>
          <div className="px-4 sm:px-6 py-6 space-y-10">
            {/* Pendências primeiro: é a única seção aqui que representa
                trabalho parado esperando alguém, e é o que o selo no botão de
                Configurações está anunciando. */}
            {showApprovalsTab && (
              <section className="space-y-4">
                <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground pb-2 border-b border-border/40">
                  Aprovações pendentes
                  {pendingCount > 0 && (
                    <span className="rounded-full bg-warning px-1.5 text-[10px] font-bold leading-4 text-black/85">
                      {pendingCount > 99 ? "99+" : pendingCount}
                    </span>
                  )}
                </h3>
                <ApprovalsTab />
              </section>
            )}
            <section className="space-y-4">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground pb-2 border-b border-border/40">
                Contratos ativos
              </h3>
              <ContractsTab />
            </section>
            <section className="space-y-4">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground pb-2 border-b border-border/40">
                Governança e Aprovações
              </h3>
              <GovernanceSettingsTab />
            </section>
            <section className="space-y-4">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground pb-2 border-b border-border/40">
                Integrações
              </h3>
              <NerpFinancialToggle />
            </section>
            <section className="space-y-4">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground pb-2 border-b border-border/40">
                Outras configurações
              </h3>
              <PaymentSettings />
            </section>
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}
