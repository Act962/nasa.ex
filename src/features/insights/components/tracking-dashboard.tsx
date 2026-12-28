"use client";

import { ChevronDown, ChevronUp, Filter as FilterIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DashboardHeader } from "./dashboard-header";
import { DashboardFilters } from "./dashboard-filters";
import { KPIGeneralCards } from "./kpi/general-cards";
import { StatusConversionPanel } from "./status-conversion/status-conversion-panel";
import { ChartWrapper } from "./chart-wrapper";
import dynamic from "next/dynamic";
import { useEffect, useMemo, useState } from "react";

// Charts puxam recharts (pesado) e só aparecem nesta rota de insights. Lazy com
// ssr:false mantém recharts fora do grafo até o dashboard montar de fato.
const chartLoading = () => (
  <div className="h-full min-h-48 w-full animate-pulse rounded-md bg-muted" />
);
const StatusChart = dynamic(
  () => import("./charts/status-chart").then((m) => ({ default: m.StatusChart })),
  { ssr: false, loading: chartLoading },
);
const ChannelChart = dynamic(
  () => import("./charts/channel-chart").then((m) => ({ default: m.ChannelChart })),
  { ssr: false, loading: chartLoading },
);
const AttendantChart = dynamic(
  () => import("./charts/attendant-chart").then((m) => ({ default: m.AttendantChart })),
  { ssr: false, loading: chartLoading },
);
const TagsChart = dynamic(
  () => import("./charts/tags-chart").then((m) => ({ default: m.TagsChart })),
  { ssr: false, loading: chartLoading },
);
import { Skeleton } from "@/components/ui/skeleton";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { ListLeadByRelatoryModal } from "./list-lead-by-relatory-modal";
import { SentRemindersModal } from "./sent-reminders-modal";
import { useDashboardStore } from "@/features/insights/hooks/use-dashboard-store";
import {
  useDashboardData,
  useQueryListAllTrackings,
} from "@/features/insights/hooks/use-dashboard";
import { useInsightsMembers } from "@/features/insights/hooks/use-insights-members";
import type { DashboardReport } from "@/features/insights/types";
import { authClient } from "@/lib/auth-client";
import { KPIAtendimentCards } from "./kpi/atendiment-cards";
import { AttendanceScoreCard } from "./kpi/attendance-score-card";
import { cn } from "@/lib/utils";
import { useHeaderPin } from "../context/use-header-pin";

import { WidgetList } from "./widget";
import { ChannelInsights } from "./channel-insights";
import { AppSelector } from "./app-selector";
import { CrossDataOverview } from "./cross-data-overview";
import { CrossInsightsPanel } from "./cross-insights-panel";
import { OrgLayoutProvider } from "@/features/insights/context/org-layout-provider";
import { AppMetricCard } from "./app-metric-card";
import { AddInsightButton } from "./add-insight-button";
import { LayoutEditToolbar } from "./layout-edit-toolbar";
import { AppliedTemplateBanner } from "./reports/applied-template-banner";
import { WidgetTag } from "./widget";
import {
  ForgeSection,
  SpacetimeSection,
  NasaPlannerSection,
  IntegrationsSection,
  WorkspaceSection,
  FormsSection,
  NBoxSection,
  PaymentSection,
  LinnkerSection,
  SpacePointsSection,
  StarsSection,
  SpaceStationSection,
  NasaRouteSection,
  CampanhasSection,
  TrafegoSection,
  NerpSection,
  StarFriendsSection,
  TrackingDynamicSection,
} from "./apps-sections";
import { SortableDashboardSections } from "./sortable-dashboard-sections";
import { useQueryAppsInsights } from "@/features/insights/hooks/use-dashboard";
import { useQuery } from "@tanstack/react-query";
import { orpc } from "@/lib/orpc";
import { CrossChart } from "./cross-chart/cross-chart";
import { CrossInsightTiles } from "./cross-insight-tiles";
import { InsightReport } from "./insight-report";
import { InsightsSidebar } from "./insights-sidebar";
import { useInsightsStore } from "../context/use-insights";

interface TrackingDashboardProps {
  initialData?: DashboardReport;
}

function ChartSkeleton() {
  return (
    <Card>
      <CardHeader className="pb-2">
        <Skeleton className="h-5 w-32" />
        <Skeleton className="h-3 w-48" />
      </CardHeader>
      <CardContent>
        <Skeleton className="h-75 w-full" />
      </CardContent>
    </Card>
  );
}

function KPISkeleton() {
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {Array.from({ length: 8 }).map((_, i) => (
        <Card key={i}>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <Skeleton className="h-4 w-24" />
            <Skeleton className="h-8 w-8 rounded-lg" />
          </CardHeader>
          <CardContent>
            <Skeleton className="h-7 w-20" />
            <Skeleton className="mt-2 h-3 w-32" />
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

export function TrackingDashboard({
  initialData: _initialData,
}: TrackingDashboardProps) {
  const [selectedLeadIds, setSelectedLeadIds] = useState<string[]>([]);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isSentRemindersModalOpen, setIsSentRemindersModalOpen] =
    useState(false);
  // Collapse do bloco "Todos os Apps" + "Filtros". Default expandido —
  // primeira sessão do user vê tudo. Pode recolher pra economizar espaço
  // vertical no scroll.
  const [filtersCollapsed, setFiltersCollapsed] = useState(false);
  const isHeaderPinned = useHeaderPin((s) => s.isPinned);

  const handleChartClick = (leadIds?: string[]) => {
    if (leadIds && leadIds.length > 0) {
      setSelectedLeadIds(leadIds);
      setIsModalOpen(true);
    }
  };

  const {
    trackingId,
    organizationIds,
    tagIds,
    statusIds,
    memberIds,
    workspaceIds,
    dateRange,
    settings,
    selectedModules,
    setTrackingId,
    toggleOrganizationId,
    setDateRange,
    toggleTagId,
    toggleStatusId,
    toggleMemberId,
    toggleWorkspaceId,
    toggleSection,
    setChartType,
    resetSettings,
    setSelectedModules,
  } = useDashboardStore();

  const showMembersFilter =
    selectedModules.includes("chat") || selectedModules.includes("tracking");

  // Usando Tanstack Query para fetch dos dados.
  // memberIds recorta métricas das abas Tracking/Geral E Atendimento.
  const { data, isLoading, refresh } = useDashboardData({
    trackingId,
    organizationIds,
    tagIds,
    memberIds: memberIds.length ? memberIds : undefined,
    dateRange,
  });

  // Lista de atendentes para o filtro — respeita empresas e tracking
  // selecionados. Trackings ainda é single-select no Select global, então
  // empacotamos em array de 1 elemento (ou undefined quando "ALL"/vazio).
  const trackingIdsForMembers =
    trackingId && trackingId !== "ALL" ? [trackingId] : undefined;
  const { members: insightsMembers } = useInsightsMembers({
    organizationIds: organizationIds.length ? organizationIds : undefined,
    trackingIds: trackingIdsForMembers,
    enabled: showMembersFilter,
  });
  const memberOptions = useMemo(
    () =>
      insightsMembers.map((m) => ({
        id: m.id,
        name: m.name,
        image: m.image,
      })),
    [insightsMembers],
  );
  const { trackings } = useQueryListAllTrackings(organizationIds);
  const { data: organization } = authClient.useListOrganizations();
  const { data: activeOrganization } = authClient.useActiveOrganization();
  const defaultOrganizationTo = useInsightsStore((state) => state.defaultOrganizationTo);
  // Abre filtrado na empresa atual até a pessoa escolher outra coisa no filtro.
  useEffect(() => {
    if (activeOrganization?.id) defaultOrganizationTo(activeOrganization.id);
  }, [activeOrganization?.id, defaultOrganizationTo]);

  const appsInput = {
    organizationIds: organizationIds.length ? organizationIds : undefined,
    startDate: dateRange.from?.toISOString(),
    endDate: dateRange.to?.toISOString(),
    trackingId: trackingId || undefined,
    tagIds: tagIds.length ? tagIds : undefined,
    workspaceIds: workspaceIds.length ? workspaceIds : undefined,
  };
  const { appsInsights } = useQueryAppsInsights(appsInput);

  // Meta Ads — only when integrations module is selected.
  // dateRange global tem prioridade sobre o preset; quando vazio, fallback last_30d.
  const metaInput = {
    level: "account" as const,
    ...(dateRange.from && dateRange.to
      ? {
          startDate: dateRange.from.toISOString(),
          endDate: dateRange.to.toISOString(),
        }
      : { datePreset: "last_30d" as const }),
  };
  const { data: metaInsights } = useQuery(
    selectedModules.includes("integrations")
      ? orpc.channelInsights.meta.queryOptions({ input: metaInput })
      : { queryKey: ["meta-disabled"], queryFn: () => null, enabled: false },
  );

  // Campanhas (level=campaign) — usado para enriquecer o snapshot ao salvar
  // relatório, permitindo análise de evolução por campanha entre snapshots.
  const metaCampaignsQuery = useQuery(
    selectedModules.includes("integrations") && dateRange.from && dateRange.to
      ? orpc.metaAds.snapshots.list.queryOptions({
          input: {
            level: "campaign" as const,
            startDate: dateRange.from.toISOString(),
            endDate: dateRange.to.toISOString(),
          },
        })
      : { queryKey: ["meta-campaigns-disabled"], queryFn: () => null, enabled: false },
  );

  const metaActiveAccount = useQuery(
    orpc.integrations.getActiveMetaSelection.queryOptions(),
  );
  const metaAvailableAccounts = useQuery(
    orpc.integrations.listAvailableMetaAccounts.queryOptions(),
  );

  // Agrega campanhas dos snapshots (1 linha por entityId, somando o range)
  const metaCampaignsSnapshot = useMemo(() => {
    const snaps = (metaCampaignsQuery.data?.snapshots ?? []) as any[];
    if (snaps.length === 0) return [] as any[];
    const num = (v: unknown): number =>
      typeof v === "string" ? parseFloat(v) : typeof v === "number" ? v : 0;
    const byId = new Map<string, any>();
    for (const s of snaps) {
      const key = s.entityId as string;
      const existing = byId.get(key);
      if (!existing) {
        byId.set(key, {
          metaCampaignId: key,
          name: s.entityName ?? key,
          spend: num(s.spend),
          impressions: s.impressions ?? 0,
          clicks: s.clicks ?? 0,
          conversions: s.conversions ?? 0,
          leads: s.leads ?? 0,
          reach: num(s.reach),
          conversionValue: num(s.conversionValue),
        });
      } else {
        existing.spend += num(s.spend);
        existing.impressions += s.impressions ?? 0;
        existing.clicks += s.clicks ?? 0;
        existing.conversions += s.conversions ?? 0;
        existing.leads += s.leads ?? 0;
        existing.reach = Math.max(existing.reach, num(s.reach));
        existing.conversionValue += num(s.conversionValue);
      }
    }
    // Calcula derivados
    return Array.from(byId.values()).map((c) => ({
      metaCampaignId: c.metaCampaignId,
      name: c.name,
      spend: Math.round(c.spend * 100) / 100,
      impressions: c.impressions,
      clicks: c.clicks,
      conversions: c.conversions,
      leads: c.leads,
      reach: c.reach,
      ctr: c.impressions > 0 ? (c.clicks / c.impressions) * 100 : 0,
      cpc: c.clicks > 0 ? c.spend / c.clicks : 0,
      cpm: c.impressions > 0 ? (c.spend / c.impressions) * 1000 : 0,
      cpa: c.conversions > 0 ? c.spend / c.conversions : 0,
      cpl: c.leads > 0 ? c.spend / c.leads : 0,
      roas: c.spend > 0 ? c.conversionValue / c.spend : 0,
    }));
  }, [metaCampaignsQuery.data]);

  const activeAdAccountId = metaActiveAccount.data?.adAccountId ?? null;
  const activeAdAccountName = useMemo(() => {
    const accounts = (metaAvailableAccounts.data?.adAccounts ?? []) as Array<{
      id: string;
      name?: string;
    }>;
    return accounts.find((a) => a.id === activeAdAccountId)?.name ?? null;
  }, [metaAvailableAccounts.data, activeAdAccountId]);

  const organizatins = organization || [];

  const trackingOptions = [
    { id: "ALL", name: "Todos os Trackings" },
    ...trackings.map((t) => ({ id: t.id, name: t.name })),
  ];
  const organizationOptions = [
    { id: "ALL", name: "Todos as Empresas" },
    ...organizatins.map((t) => ({ id: t.id, name: t.name })),
  ];
  // Lista de workspaces da org corrente — usada pelo filtro "Todos os Workspaces"
  // no painel de Insights. Quando o user tem múltiplas orgs selecionadas o
  // filtro continua mostrando workspaces da org ATIVA (limitação do
  // workspace.list atual; aceitável pra MVP).
  const { data: workspacesData } = useQuery(
    orpc.workspace.list.queryOptions({ input: {} }),
  );
  const workspaceOptions = (workspacesData?.workspaces ?? []).map((w) => ({
    id: w.id,
    name: w.name,
  }));

  const showTrackingFilters = selectedModules.includes("tracking");

  // Conteúdo dos botões de ação que vão dentro da sidebar — extraído pra
  // variável só pra deixar o JSX da estrutura raiz mais legível.
  const sidebarActions = (
    <DashboardHeader
      settings={settings}
      onToggleSection={toggleSection}
      onChartTypeChange={setChartType}
      onReset={resetSettings}
      onRefresh={refresh}
      isLoading={isLoading}
      filters={{
        trackingId,
        organizationIds,
        tagIds,
        dateRange,
      }}
      modules={selectedModules}
      snapshotData={{
        period: {
          startDate: appsInput.startDate,
          endDate: appsInput.endDate,
        },
        // ── Tracking (KPIs base + charts) ─────────────────────────
        summary: data?.summary,
        charts: data
          ? {
              byStatus: data.byStatus,
              byChannel: data.byChannel,
              byAttendant: data.byAttendant,
              topTags: data.topTags,
            }
          : undefined,
        // ── Apps insights (payload completo de getAppsInsights) ───
        // Salva todos os campos calculados pelo backend — a página de
        // relatório reproduz a mesma seção de cada app usando a
        // section-prefs salva.
        apps: appsInsights ?? undefined,
        // ── Tracking compatibilidade legado ───────────────────────
        // Mantém o shape antigo `tracking: { totalLeads, wonLeads, ... }`
        // pra não quebrar campaigns-evolution e relatórios já salvos.
        tracking: data?.summary
          ? {
              totalLeads: data.summary.totalLeads,
              wonLeads: data.summary.wonLeads,
              activeLeads: data.summary.activeLeads,
              conversionRate: data.summary.conversionRate,
            }
          : undefined,
        // ── Meta Ads ──────────────────────────────────────────────
        metaAds:
          metaInsights?.connected && metaInsights.data
            ? {
                spend: metaInsights.data.spend,
                leads: metaInsights.data.leads,
                cpl: metaInsights.data.cpl,
                roas: metaInsights.data.roas,
                impressions: metaInsights.data.impressions,
                clicks: metaInsights.data.clicks,
                ctr: metaInsights.data.ctr,
                // Rastreabilidade: qual ad account gerou estes números
                adAccountId: activeAdAccountId,
                adAccountName: activeAdAccountName,
                capturedAt: new Date().toISOString(),
                // Granularidade por campanha — usada pelo gráfico de
                // evolução em /insights/relatorios.
                campaigns: metaCampaignsSnapshot,
              }
            : metaCampaignsSnapshot.length > 0
              ? {
                  // Fallback: sem live mas há snapshots persistidos
                  adAccountId: activeAdAccountId,
                  adAccountName: activeAdAccountName,
                  capturedAt: new Date().toISOString(),
                  campaigns: metaCampaignsSnapshot,
                }
              : undefined,
        filters: {
          trackingId,
          organizationIds,
          tagIds,
          dateRange,
        },
        modules: selectedModules,
      }}
    />
  );

  return (
    <OrgLayoutProvider>
      <div>
        <div className="flex h-full w-full">
          <InsightsSidebar actions={sidebarActions} />
          <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
            {/* Header sticky só quando o user fixou (botão de pin no
                sidebar). Permite scroll livre ou header fixo conforme
                preferência. */}
            <div
              className={cn(
                "bg-background/95 backdrop-blur-sm border-b py-4 space-y-4 px-2 sm:px-6",
                isHeaderPinned && "sm:sticky top-0 z-10",
              )}
            >
              <LayoutEditToolbar />
              <AppliedTemplateBanner />

          {/* Toggle pra recolher "Todos os Apps" + "Filtros" — bloco que
              ocupa bastante espaço vertical e nem sempre precisa ficar à
              vista. Contador mostra quantos filtros estão ativos pra dar
              feedback mesmo recolhido. */}
          <div className="flex items-center justify-between gap-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 gap-1.5 px-2 text-xs text-muted-foreground"
              onClick={() => setFiltersCollapsed((v) => !v)}
              title={
                filtersCollapsed
                  ? "Expandir apps e filtros"
                  : "Recolher apps e filtros"
              }
              aria-expanded={!filtersCollapsed}
            >
              <FilterIcon className="size-3.5" />
              <span>Apps e Filtros</span>
              {(() => {
                const count =
                  (organizationIds.length > 0 ? 1 : 0) +
                  (workspaceIds.length > 0 ? 1 : 0) +
                  (showTrackingFilters && trackingId ? 1 : 0) +
                  (showTrackingFilters && tagIds.length > 0 ? 1 : 0) +
                  (showTrackingFilters && statusIds.length > 0 ? 1 : 0);
                if (count === 0) return null;
                return (
                  <span className="ml-1 rounded-full bg-primary/15 px-1.5 py-0.5 text-[10px] font-semibold text-primary">
                    {count} {count === 1 ? "ativo" : "ativos"}
                  </span>
                );
              })()}
              {filtersCollapsed ? (
                <ChevronDown className="size-3.5" />
              ) : (
                <ChevronUp className="size-3.5" />
              )}
            </Button>
          </div>

          {!filtersCollapsed && (
            <>
              {/* App Selector */}
              <AppSelector
                selected={selectedModules}
                onChange={setSelectedModules}
              />

              {/* Filters — tracking/tags only when tracking module selected */}
              <DashboardFilters
                trackingId={
                  showTrackingFilters ? trackingId || "ALL" : undefined
                }
                organizationIds={organizationIds}
                tagIds={showTrackingFilters ? tagIds : []}
                dateRange={dateRange}
                trackingOptions={showTrackingFilters ? trackingOptions : []}
                organizationOptions={organizationOptions}
                onTrackingChange={(id) =>
                  setTrackingId(id === "ALL" ? "" : id)
                }
                onOrganizationToggle={toggleOrganizationId}
                onTagToggle={toggleTagId}
                onDateRangeChange={setDateRange}
                statusIds={showTrackingFilters ? statusIds : []}
                onStatusToggle={toggleStatusId}
                showStatusFilter={showTrackingFilters}
                workspaceIds={workspaceIds}
                workspaceOptions={workspaceOptions}
                onWorkspaceToggle={toggleWorkspaceId}
                showTrackingFilter={showTrackingFilters}
                showTagsFilter={showTrackingFilters}
                memberIds={memberIds}
                memberOptions={memberOptions}
                onMemberToggle={toggleMemberId}
                showMembersFilter={showMembersFilter}
              />
            </>
          )}
        </div>

        <div className="px-2 sm:px-6">
          {/* ── VISÃO GERAL CRUZADA ──────────────────────────────────────────── */}
          <div className="pt-6 space-y-8"
          >
            {/* Gráfico Cruzado: filtros próprios por série; não segue o menu. */}
            <CrossChart />
            {/* Cartões de cruzamento seguem o menu de filtros, como o resto da página. */}
            <CrossInsightTiles
              tracking={
                data?.summary
                  ? {
                      totalLeads: data.summary.totalLeads,
                      wonLeads: data.summary.wonLeads,
                      activeLeads: data.summary.activeLeads,
                    }
                  : undefined
              }
              chat={
                appsInsights?.chat
                  ? {
                      totalConversations: appsInsights.chat.totalConversations,
                      totalMessages: appsInsights.chat.totalMessages,
                      attendedConversations:
                        appsInsights.chat.attendedConversations,
                      unattendedConversations:
                        appsInsights.chat.unattendedConversations,
                    }
                  : undefined
              }
              forge={
                appsInsights?.forge
                  ? {
                      totalProposals: appsInsights.forge.totalProposals,
                      rascunho: appsInsights.forge.rascunho,
                      enviadas: appsInsights.forge.enviadas,
                      visualizadas: appsInsights.forge.visualizadas,
                      pagas: appsInsights.forge.pagas,
                      expiradas: appsInsights.forge.expiradas,
                      canceladas: appsInsights.forge.canceladas,
                      revenueTotal: appsInsights.forge.revenueTotal,
                      revenuePipeline: appsInsights.forge.revenuePipeline,
                      leadsWithPaidProposal: appsInsights.forge.leadsWithPaidProposal,
                    }
                  : undefined
              }
              spacetime={
                appsInsights?.spacetime
                  ? {
                      total: appsInsights.spacetime.total,
                      pending: appsInsights.spacetime.pending,
                      confirmed: appsInsights.spacetime.confirmed,
                      done: appsInsights.spacetime.done,
                      cancelled: appsInsights.spacetime.cancelled,
                      noShow: appsInsights.spacetime.noShow,
                    }
                  : undefined
              }
              nasaPlanner={
                appsInsights?.nasaPlanner
                  ? {
                      total: appsInsights.nasaPlanner.total,
                      draft: appsInsights.nasaPlanner.draft,
                      published: appsInsights.nasaPlanner.published,
                      scheduled: appsInsights.nasaPlanner.scheduled,
                    }
                  : undefined
              }
              metaAds={
                metaInsights?.connected && metaInsights.data
                  ? {
                      spend: metaInsights.data.spend,
                      roas: metaInsights.data.roas,
                      leads: metaInsights.data.leads,
                      clicks: metaInsights.data.clicks,
                      impressions: metaInsights.data.impressions,
                    }
                  : undefined
              }
            />

            {/* AI Report + PDF Download */}
            <InsightReport
              selectedModules={selectedModules}
              period={{
                startDate: appsInput.startDate,
                endDate: appsInput.endDate,
              }}
              orgName={organizatins[0]?.name ?? "Minha Empresa"}
              tracking={
                data?.summary
                  ? {
                      totalLeads: data.summary.totalLeads,
                      wonLeads: data.summary.wonLeads,
                      activeLeads: data.summary.activeLeads,
                      conversionRate: data.summary.conversionRate,
                    }
                  : undefined
              }
              chat={appsInsights?.chat}
              forge={appsInsights?.forge}
              spacetime={appsInsights?.spacetime}
              nasaPlanner={appsInsights?.nasaPlanner}
              metaAds={
                metaInsights?.connected && metaInsights.data
                  ? {
                      spend: metaInsights.data.spend,
                      roas: metaInsights.data.roas,
                      leads: metaInsights.data.leads,
                      clicks: metaInsights.data.clicks,
                      impressions: metaInsights.data.impressions,
                      ctr: metaInsights.data.ctr,
                      cpl: metaInsights.data.cpl,
                    }
                  : undefined
              }
            />

            <CrossDataOverview
              selectedModules={selectedModules}
              tracking={
                data?.summary
                  ? {
                      totalLeads: data.summary.totalLeads,
                      wonLeads: data.summary.wonLeads,
                      conversionRate: data.summary.conversionRate,
                      activeLeads: data.summary.activeLeads,
                    }
                  : undefined
              }
              chat={
                appsInsights?.chat
                  ? {
                      totalConversations: appsInsights.chat.totalConversations,
                      totalMessages: appsInsights.chat.totalMessages,
                      attendedConversations:
                        appsInsights.chat.attendedConversations,
                      attendanceRate: appsInsights.chat.attendanceRate,
                    }
                  : undefined
              }
              forge={
                appsInsights?.forge
                  ? {
                      totalProposals: appsInsights.forge.totalProposals,
                      pagas: appsInsights.forge.pagas,
                      revenueTotal: appsInsights.forge.revenueTotal,
                      revenuePipeline: appsInsights.forge.revenuePipeline,
                    }
                  : undefined
              }
              spacetime={
                appsInsights?.spacetime
                  ? {
                      total: appsInsights.spacetime.total,
                      done: appsInsights.spacetime.done,
                      conversionRate: appsInsights.spacetime.conversionRate,
                    }
                  : undefined
              }
              nasaPlanner={
                appsInsights?.nasaPlanner
                  ? {
                      total: appsInsights.nasaPlanner.total,
                      published: appsInsights.nasaPlanner.published,
                    }
                  : undefined
              }
              metaAds={
                metaInsights?.connected && metaInsights.data
                  ? {
                      spend: metaInsights.data.spend,
                      roas: metaInsights.data.roas,
                      leads: metaInsights.data.leads,
                      cpl: metaInsights.data.cpl,
                    }
                  : undefined
              }
            />

            <CrossInsightsPanel />

            {/* App-specific sections + tags + métricas — drag & drop unificado */}
            <SortableDashboardSections
              selectedModules={selectedModules}
              sections={{
                tracking: null,
                chat: null,
                forge: appsInsights?.forge ? <ForgeSection data={appsInsights.forge} /> : null,
                spacetime: appsInsights?.spacetime ? <SpacetimeSection data={appsInsights.spacetime} /> : null,
                "nasa-planner": appsInsights?.nasaPlanner ? <NasaPlannerSection data={appsInsights.nasaPlanner} /> : null,
                integrations: (
                  <IntegrationsSection
                    metaAds={
                      metaInsights?.connected && metaInsights.data
                        ? {
                            connected: true,
                            data: {
                              spend: metaInsights.data.spend,
                              leads: metaInsights.data.leads,
                              clicks: metaInsights.data.clicks,
                              impressions: metaInsights.data.impressions,
                              ctr: metaInsights.data.ctr,
                              cpl: metaInsights.data.cpl,
                              roas: metaInsights.data.roas,
                            },
                          }
                        : undefined
                    }
                  />
                ),
                workspace: appsInsights?.workspace ? <WorkspaceSection data={appsInsights.workspace} /> : null,
                forms: appsInsights?.forms ? <FormsSection data={appsInsights.forms} /> : null,
                nbox: appsInsights?.nbox ? <NBoxSection data={appsInsights.nbox} /> : null,
                payment: appsInsights?.payment ? <PaymentSection data={appsInsights.payment} /> : null,
                linnker: appsInsights?.linnker ? <LinnkerSection data={appsInsights.linnker} /> : null,
                "space-points": appsInsights?.spacePoints ? <SpacePointsSection data={appsInsights.spacePoints} /> : null,
                stars: appsInsights?.stars ? <StarsSection data={appsInsights.stars} /> : null,
                "space-station": appsInsights?.spaceStation ? <SpaceStationSection data={appsInsights.spaceStation} /> : null,
                "nasa-route": appsInsights?.nasaRoute ? <NasaRouteSection data={appsInsights.nasaRoute} /> : null,
                campanhas: appsInsights?.campanhas ? <CampanhasSection data={appsInsights.campanhas} /> : null,
                trafego: appsInsights?.trafego ? <TrafegoSection data={appsInsights.trafego} /> : null,
                nerp: appsInsights?.nerp ? <NerpSection data={appsInsights.nerp} /> : null,
                "star-friends": appsInsights?.starFriends ? <StarFriendsSection data={appsInsights.starFriends} /> : null,
              }}
              renderTagTile={(b) => (
                <WidgetTag
                  title={b.title ?? "Tag"}
                  tagId={b.tagId}
                  organizationId={organizationIds[0] ?? ""}
                  id={b.id}
                  organizationIds={organizationIds}
                />
              )}
              renderAppMetric={(b) => (
                <AppMetricCard
                  blockId={b.id}
                  appSlug={b.appSlug}
                  metricKey={b.metricKey}
                  label={b.label}
                />
              )}
              renderAddAnchor={() => (
                <AddInsightButton organizationIds={organizationIds} />
              )}
            />

            <WidgetList
              organizationIds={organizationIds}
              endDate={dateRange.to?.toISOString()}
              trackingId={trackingId || undefined}
              memberIds={memberIds.length ? memberIds : undefined}
            />
          </div>

          {/* ── TRACKING (só com o App Tracking marcado no seletor) ───────────── */}
          {showTrackingFilters && (
            <div className="pt-10 space-y-6"
            >
              {settings.visibleSections.summary && (
                <section>
                  <h2 className="mb-4 text-lg font-semibold">
                    Leads & Pipeline
                  </h2>
                  {isLoading ? (
                    <KPISkeleton />
                  ) : (
                    <KPIGeneralCards summary={data.summary} />
                  )}
                </section>
              )}
              {settings.visibleSections.statusConversion && (
                <StatusConversionPanel
                  trackingId={trackingId}
                  organizationIds={organizationIds}
                  statusIds={statusIds}
                  tagIds={tagIds}
                  dateRange={dateRange}
                  onHide={() => toggleSection("statusConversion")}
                />
              )}
              {/* Seção de performance personalizável — começa vazia,
                  user adiciona via "+ Adicionar Insight". Mostra tempo
                  por status, performance por atendente, etc. */}
              {!isLoading && (
                <TrackingDynamicSection
                  summary={data.summary as unknown as Record<string, unknown>}
                  extras={appsInsights?.tracking}
                />
              )}
              <div className={cn("grid gap-6 lg:grid-cols-2")}>
                {settings.visibleSections.byStatus &&
                  (isLoading ? (
                    <ChartSkeleton />
                  ) : (
                    <ChartWrapper
                      title="Leads por Status"
                      description="Distribuição por status atual"
                      chartType={settings.chartTypes.byStatus}
                      onChartTypeChange={(type) =>
                        setChartType("byStatus", type)
                      }
                      isVisible={settings.visibleSections.byStatus}
                      onVisibilityToggle={() => toggleSection("byStatus")}
                    >
                      <StatusChart
                        data={data.byStatus}
                        chartType={settings.chartTypes.byStatus}
                        onClick={handleChartClick}
                      />
                    </ChartWrapper>
                  ))}
                {settings.visibleSections.byChannel &&
                  (isLoading ? (
                    <ChartSkeleton />
                  ) : (
                    <ChartWrapper
                      title="Leads por Canal"
                      description="Origem dos leads por canal"
                      chartType={settings.chartTypes.byChannel}
                      onChartTypeChange={(type) =>
                        setChartType("byChannel", type)
                      }
                      isVisible={settings.visibleSections.byChannel}
                      onVisibilityToggle={() => toggleSection("byChannel")}
                    >
                      <ChannelChart
                        data={data.byChannel}
                        chartType={settings.chartTypes.byChannel}
                        onClick={handleChartClick}
                      />
                    </ChartWrapper>
                  ))}
                {settings.visibleSections.byAttendant &&
                  (isLoading ? (
                    <ChartSkeleton />
                  ) : (
                    <ChartWrapper
                      title="Performance por Atendente"
                      description="Total de leads e conversões por responsável"
                      chartType={settings.chartTypes.byAttendant}
                      onChartTypeChange={(type) =>
                        setChartType("byAttendant", type)
                      }
                      isVisible={settings.visibleSections.byAttendant}
                      onVisibilityToggle={() => toggleSection("byAttendant")}
                    >
                      <AttendantChart
                        data={data.byAttendant}
                        chartType={settings.chartTypes.byAttendant}
                        onClick={handleChartClick}
                      />
                    </ChartWrapper>
                  ))}
                {settings.visibleSections.topTags &&
                  (isLoading ? (
                    <ChartSkeleton />
                  ) : (
                    <ChartWrapper
                      title="Top Tags"
                      description="Tags mais utilizadas nos leads"
                      chartType={settings.chartTypes.topTags}
                      onChartTypeChange={(type) =>
                        setChartType("topTags", type)
                      }
                      isVisible={settings.visibleSections.topTags}
                      onVisibilityToggle={() => toggleSection("topTags")}
                    >
                      <TagsChart
                        data={data.topTags}
                        chartType={settings.chartTypes.topTags}
                        onClick={handleChartClick}
                      />
                    </ChartWrapper>
                  ))}
              </div>
            </div>
          )}

          {/* ── ATENDIMENTO ───────────────────────────────────────────────────── */}
          {selectedModules.includes("chat") && (
            <div className="pt-10 space-y-6"
            >
              <h2 className="mb-4 text-lg font-semibold">Atendimento</h2>
              <KPIAtendimentCards
                summary={data.summary}
                onSentRemindersClick={() => setIsSentRemindersModalOpen(true)}
              />
              <AttendanceScoreCard
                trackingId={trackingIdsForMembers?.[0]}
                startDate={dateRange.from?.toISOString()}
                endDate={dateRange.to?.toISOString()}
              />
            </div>
          )}

          {/* ── CANAIS ────────────────────────────────────────────────────────── */}
          {selectedModules.includes("integrations") && (
            <div className="pt-10"
            >
              <ChannelInsights />
            </div>
          )}
            </div>
          </div>
        </div>

        <div className="px-2 sm:px-6">
          <ListLeadByRelatoryModal
            isOpen={isModalOpen}
            onOpenChange={setIsModalOpen}
            leadIds={selectedLeadIds}
          />
          <SentRemindersModal
            isOpen={isSentRemindersModalOpen}
            onOpenChange={setIsSentRemindersModalOpen}
            trackingId={trackingId}
            organizationIds={organizationIds}
            dateRange={dateRange}
          />
        </div>
      </div>
    </OrgLayoutProvider>
  );
}
