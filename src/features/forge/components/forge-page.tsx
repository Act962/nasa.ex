"use client";

import { useState } from "react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { CalculatorIcon, ChevronRight, ClipboardList, FileSignatureIcon, Flame, LayoutDashboardIcon, PackageIcon, ScrollTextIcon, Settings, Zap } from "lucide-react";
import { useRegisterOrbitDock } from "@/components/orbit-dock/orbit-dock-store";
import { ToastProvider } from "@/contexts/toast-context";
import { ForgeDashboard } from "./dashboard/forge-dashboard";
import { ProductsTab } from "./products/products-tab";
import { ProposalsTab } from "./proposals/proposals-tab";
import { ContractsTab } from "./contracts/contracts-tab";
import { SimulatorTab } from "./simulator/simulator-tab";
import { ForgeSettingsPanel } from "./settings/forge-settings";
import { QuotesTab } from "./quotes/quotes-tab";
import { NoticeNumbersCard } from "./automation/notice-numbers-card";
import { QuoteSettingsCard } from "./quotes/quote-settings-card";
import { useForgeSettings } from "../hooks/use-forge";
import { ProposalAutomationTab } from "./automation/proposal-automation-tab";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { StarsWidget } from "@/features/stars";
import { SpacePointWidget } from "@/features/space-point";
import { HeaderTracking } from "@/features/leads/components/header-tracking";
import { ASTRO_COMMAND_EXAMPLES } from "@/features/astro-commander/lib/command-examples";
import { authClient } from "@/lib/auth-client";
import { useForgeRealtime } from "../hooks/use-forge-realtime";
import { GUIDE_ANCHORS } from "@/features/astro-guides/lib/anchors";
import { AppReportButton } from "@/features/insights/components/app-report-button";

const FORGE_SECTION_META: Record<string, { title: string; subtitle: string }> = {
  quotes: { title: "O.S. e Orçamentos", subtitle: "Custo, margem e envio ao cliente" },
  dashboard: { title: "Painel", subtitle: "Resumo de propostas e contratos" },
  proposals: { title: "Propostas", subtitle: "Crie, envie e acompanhe" },
  contracts: { title: "Contratos", subtitle: "Assinaturas e vigências" },
  products: { title: "Produtos", subtitle: "Catálogo para as propostas" },
  simulator: { title: "Simulador", subtitle: "Monte simulações de preço" },
  automation: { title: "Automação", subtitle: "O que acontece a cada passo da proposta" },
};

export function ForgePage({ initialTab, initialQuoteId }: { initialTab?: string; initialQuoteId?: string } = {}) {
  // Propostas criadas ou alteradas pelo ASTRO aparecem sem recarregar (spec 0032).
  useForgeRealtime();
  const [settingsOpen, setSettingsOpen] = useState(false);
  // Empresa de serviço técnico: "O.S. e Orçamentos" vem primeiro (spec 0161, RF-1).
  const { data: forgeSettingsData } = useForgeSettings();
  const isServiceOrdersEnabled = forgeSettingsData?.settings.isServiceOrdersEnabled ?? false;
  const [chosenTab, setChosenTab] = useState<string | null>(initialTab ?? null);
  const activeTab = chosenTab ?? (isServiceOrdersEnabled ? "quotes" : "dashboard");
  const setActiveTab = setChosenTab;
  // No celular as abas principais também ficam no dock em órbita.
  useRegisterOrbitDock({
    leftItems: [
      isServiceOrdersEnabled
        ? { label: "O.S.", icon: <ClipboardList />, onSelect: () => setActiveTab("quotes"), isActive: activeTab === "quotes" }
        : { label: "Painel", icon: <LayoutDashboardIcon />, onSelect: () => setActiveTab("dashboard"), isActive: activeTab === "dashboard" },
      { label: "Propostas", icon: <ScrollTextIcon />, onSelect: () => setActiveTab("proposals"), isActive: activeTab === "proposals" },
    ],
    rightItems: [
      { label: "Contratos", icon: <FileSignatureIcon />, onSelect: () => setActiveTab("contracts"), isActive: activeTab === "contracts" },
      { label: "Produtos", icon: <PackageIcon />, onSelect: () => setActiveTab("products"), isActive: activeTab === "products" },
    ],
  });
  const { data: session } = authClient.useSession();
  const isSystemAdmin = Boolean(
    (session?.user as { isSystemAdmin?: boolean } | undefined)?.isSystemAdmin,
  );

  return (
    <ToastProvider>
      <div className="h-full w-full flex flex-col">
      {/* Top header */}
      <HeaderTracking
        title="Comercial"
        isTitleHidden
        astroCommand={{ examples: ASTRO_COMMAND_EXAMPLES.forge, isHiddenOnMobile: true }}
      />
      <div className="flex shrink-0 items-center justify-between gap-3 px-4 pt-2 pb-3 md:px-6 md:pt-6 md:pb-4">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="grid size-10 shrink-0 place-items-center rounded-full bg-info shadow-sm">
            <Flame className="size-5 text-white" />
          </div>
          <div className="min-w-0">
            {/* Celular: o título é a seção atual (o menu de baixo troca de seção); computador: o nome do app. */}
            <h1 className="truncate text-xl leading-tight font-bold tracking-tight md:hidden">
              {FORGE_SECTION_META[activeTab]?.title ?? "Comercial"}
            </h1>
            <h1 className="hidden text-lg leading-tight font-black tracking-tight md:block">COMERCIAL</h1>
            <p className="truncate text-xs text-muted-foreground">
              <span className="md:hidden">{FORGE_SECTION_META[activeTab]?.subtitle ?? "Propostas comerciais e contratos"}</span>
              <span className="max-md:hidden">Propostas comerciais e contratos</span>
            </p>
          </div>
        </div>
        <Button
          size="icon"
          variant="ghost"
          className="size-10 shrink-0 rounded-full bg-knob md:size-9 md:bg-transparent"
          onClick={() => setSettingsOpen(true)}
          data-guide={GUIDE_ANCHORS.forgeSettingsButton.id}
          title="Configurações do Comercial"
          aria-label="Configurações do Comercial"
        >
          <Settings className="size-4" />
        </Button>
      </div>

      {/* Tabs */}
      <Tabs value={activeTab} onValueChange={setActiveTab} className="flex-1 flex flex-col min-h-0">
        {/* No celular as seções ficam no menu de baixo; as abas ficam só no computador. */}
        <div className="shrink-0 overflow-x-auto px-6 pt-2 max-md:sr-only">
          <TabsList className="h-10">
            {isServiceOrdersEnabled && (
              <TabsTrigger
                value="quotes"
                className="gap-1.5 text-xs font-semibold data-[state=active]:border-foreground data-[state=active]:bg-transparent data-[state=active]:text-foreground"
                data-guide={GUIDE_ANCHORS.forgeQuotesTab.id}
              >
                <ClipboardList className="size-3.5" /> O.S. e Orçamentos
              </TabsTrigger>
            )}
            <TabsTrigger value="dashboard" className="gap-1.5 text-xs">
              <LayoutDashboardIcon className="size-3.5" /> Painel
            </TabsTrigger>
            <TabsTrigger value="proposals" className="gap-1.5 text-xs" data-guide={GUIDE_ANCHORS.forgeProposalsTab.id}>
              <ScrollTextIcon className="size-3.5" /> Propostas
            </TabsTrigger>
            <TabsTrigger value="contracts" className="gap-1.5 text-xs">
              <FileSignatureIcon className="size-3.5" /> Contratos
            </TabsTrigger>
            <TabsTrigger value="products" className="gap-1.5 text-xs" data-guide={GUIDE_ANCHORS.forgeProductsTab.id}>
              <PackageIcon className="size-3.5" /> Produtos
            </TabsTrigger>
            <TabsTrigger value="automation" className="gap-1.5 text-xs" data-guide={GUIDE_ANCHORS.forgeAutomationTab.id}>
              <Zap className="size-3.5" /> Automação
            </TabsTrigger>
            {isSystemAdmin && (
              <TabsTrigger value="simulator" className="gap-1.5 text-xs">
                <CalculatorIcon className="size-3.5" /> Simulador
              </TabsTrigger>
            )}
          </TabsList>
        </div>

        <div className="flex-1 overflow-y-auto">
          {isServiceOrdersEnabled && (
            <TabsContent value="quotes" className="mt-0 px-4 pt-1 pb-6 md:px-6 md:py-6">
              <QuotesTab initialQuoteId={initialQuoteId} />
            </TabsContent>
          )}
          <TabsContent value="dashboard" className="mt-0 px-4 pt-1 pb-6 md:px-6 md:py-6">
            <ForgeDashboard />
          </TabsContent>
          <TabsContent value="products" className="mt-0 px-4 pt-1 pb-6 md:px-6 md:py-6">
            <ProductsTab />
          </TabsContent>
          <TabsContent value="proposals" className="mt-0 px-4 pt-1 pb-6 md:px-6 md:py-6">
            <ProposalsTab />
          </TabsContent>
          <TabsContent value="contracts" className="mt-0 px-4 pt-1 pb-6 md:px-6 md:py-6">
            <ContractsTab />
          </TabsContent>
          <TabsContent value="automation" className="mt-0 px-4 pt-1 pb-6 md:px-6 md:py-6">
            <ProposalAutomationTab onOpenProposals={() => setActiveTab("proposals")} />
          </TabsContent>
          {isSystemAdmin && (
            <TabsContent value="simulator" className="mt-0 px-4 pt-1 pb-6 md:px-6 md:py-6">
              <SimulatorTab />
            </TabsContent>
          )}
        </div>
      </Tabs>

      {/* Settings Sheet */}
      <Sheet open={settingsOpen} onOpenChange={setSettingsOpen}>
        {/* Sem w-full: a gaveta flutua a 8px da borda e já ocupa a largura certa (w-full passava da tela). */}
        <SheetContent side="right" className="overflow-x-hidden overflow-y-auto sm:max-w-xl">
          <SheetHeader className="flex-row flex-wrap items-center justify-between gap-2 pr-12">
            <SheetTitle className="flex items-center gap-2">
              <Settings className="size-4" /> Configurações do Comercial
            </SheetTitle>
            <AppReportButton appModule="forge" />
          </SheetHeader>
          <QuoteSettingsCard />
          <NoticeNumbersCard />
          <ForgeSettingsPanel />
          <div className="min-w-0 px-4 pb-4">
            {/* A automação mora numa aba própria; o atalho fica aqui para quem procura na engrenagem e para o celular. */}
            <Button
              type="button"
              variant="outline"
              className="h-auto w-full justify-between gap-3 py-3 text-left"
              onClick={() => {
                setSettingsOpen(false);
                setActiveTab("automation");
              }}
            >
              <span className="flex items-center gap-2">
                <Zap className="size-4 text-info" />
                <span>
                  <span className="block text-sm font-medium">Automação da proposta</span>
                  <span className="block text-xs font-normal text-muted-foreground">
                    Coluna, tag, avisos à equipe e ao cliente, modelo de contrato
                  </span>
                </span>
              </span>
              <ChevronRight className="size-4 shrink-0" />
            </Button>
          </div>
        </SheetContent>
      </Sheet>
    </div>
    </ToastProvider>
  );
}
