import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import type { AppModule, ChartType, DashboardSettings, DateRange } from "../types";
import { ALL_MODULES } from "../types";
import type { AppChartConfig, CrossChartConfig } from "../lib/cross-chart-catalog";

interface DashboardState {
  trackingId?: string;
  organizationIds: string[];
  /** A pessoa já escolheu empresas no filtro. Enquanto não escolher, o filtro segue a empresa ativa. */
  hasChosenOrganizations: boolean;
  tagIds: string[];
  statusIds: string[];
  memberIds: string[];
  workspaceIds: string[];
  dateRange: DateRange;
  settings: DashboardSettings;
  selectedModules: AppModule[];
  moduleOrder: AppModule[];
  /** Configuração de resgate (Para Resgatar) — persistida na sessão. */
  rescueSlaHours?: number;
  rescueStuckDays?: number;
  /** Gráfico Cruzado como o usuário deixou (séries, filtros, tipo, agrupamento). */
  crossChart?: CrossChartConfig;
  /** Gráfico "Evolução" de cada App como o usuário deixou. */
  appCharts: Partial<Record<AppModule, AppChartConfig>>;
}

interface DashboardActions {
  setTrackingId: (trackingId: string) => void;
  setDateRange: (dateRange: DateRange) => void;
  setTagIds: (tagIds: string[]) => void;
  setStatusIds: (statusIds: string[]) => void;
  setOrganizationIds: (organizationIds: string[]) => void;
  setMemberIds: (memberIds: string[]) => void;
  setWorkspaceIds: (workspaceIds: string[]) => void;
  toggleOrganizationId: (organizationId: string) => void;
  /** Marca a empresa ativa quando a pessoa ainda não escolheu nenhuma. */
  defaultOrganizationTo: (organizationId: string) => void;
  toggleTagId: (tagId: string) => void;
  toggleStatusId: (statusId: string) => void;
  toggleMemberId: (memberId: string) => void;
  toggleWorkspaceId: (workspaceId: string) => void;
  toggleSection: (section: keyof DashboardSettings["visibleSections"]) => void;
  setChartType: (
    chart: keyof DashboardSettings["chartTypes"],
    type: ChartType,
  ) => void;
  resetSettings: () => void;
  setSelectedModules: (modules: AppModule[]) => void;
  setModuleOrder: (order: AppModule[]) => void;
  resetModuleOrder: () => void;
  setRescueConfig: (config: { slaHours: number; stuckDays: number }) => void;
  setCrossChart: (config: CrossChartConfig) => void;
  setAppChart: (appModule: AppModule, config: AppChartConfig) => void;
}

const defaultSettings: DashboardSettings = {
  visibleSections: {
    summary: true,
    byStatus: true,
    byChannel: true,
    byAttendant: true,
    topTags: true,
    statusConversion: true,
  },
  chartTypes: {
    byStatus: "bar",
    byChannel: "pie",
    byAttendant: "bar",
    topTags: "bar",
  },
};

export const useInsightsStore = create<DashboardState & DashboardActions>()(
  persist(
    (set) => ({
      trackingId: undefined,
      organizationIds: [],
      hasChosenOrganizations: false,
      tagIds: [],
      statusIds: [],
      memberIds: [],
      workspaceIds: [],
      dateRange: { from: undefined, to: undefined },
      settings: defaultSettings,
      selectedModules: ALL_MODULES,
      moduleOrder: ALL_MODULES,
      rescueSlaHours: 24,
      rescueStuckDays: 7,
      crossChart: undefined,
      appCharts: {},

      // Status é escopado por tracking — trocar de funil (ou de org, que
      // zera o tracking) precisa limpar `statusIds`, senão o painel filtra
      // por IDs de outro tracking e mostra 0 em tudo.
      setTrackingId: (trackingId) => set({ trackingId, statusIds: [] }),
      setDateRange: (dateRange) => set({ dateRange }),
      setTagIds: (tagIds) => set({ tagIds }),
      setStatusIds: (statusIds) => set({ statusIds }),
      setMemberIds: (memberIds) => set({ memberIds }),
      setWorkspaceIds: (workspaceIds) => set({ workspaceIds }),
      setOrganizationIds: (organizationIds) =>
        set({ organizationIds, hasChosenOrganizations: true, trackingId: undefined, statusIds: [] }),

      defaultOrganizationTo: (organizationId) =>
        set((state) => {
          if (state.hasChosenOrganizations) return state;
          if (state.organizationIds.length === 1 && state.organizationIds[0] === organizationId) return state;
          return { organizationIds: [organizationId], trackingId: undefined, statusIds: [] };
        }),

      toggleMemberId: (memberId) =>
        set((state) => ({
          memberIds: state.memberIds.includes(memberId)
            ? state.memberIds.filter((id) => id !== memberId)
            : [...state.memberIds, memberId],
        })),

      // "ALL" como sentinel pra resetar pra "todos os workspaces"
      // (workspaceIds=[] significa todos no backend).
      toggleWorkspaceId: (workspaceId) => {
        if (workspaceId === "ALL") {
          set({ workspaceIds: [] });
          return;
        }
        set((state) => ({
          workspaceIds: state.workspaceIds.includes(workspaceId)
            ? state.workspaceIds.filter((id) => id !== workspaceId)
            : [...state.workspaceIds, workspaceId],
        }));
      },

      toggleOrganizationId: (organizationId) => {
        if (organizationId === "ALL") {
          set({ organizationIds: [], hasChosenOrganizations: true, trackingId: undefined, statusIds: [] });
          return;
        }

        set((state) => {
          const newOrganizationIds = state.organizationIds.includes(
            organizationId,
          )
            ? state.organizationIds.filter((id) => id !== organizationId)
            : [...state.organizationIds, organizationId];
          return {
            organizationIds: newOrganizationIds,
            hasChosenOrganizations: true,
            trackingId: undefined,
            statusIds: [],
          };
        });
      },

      toggleTagId: (tagId) =>
        set((state) => ({
          tagIds: state.tagIds.includes(tagId)
            ? state.tagIds.filter((id) => id !== tagId)
            : [...state.tagIds, tagId],
        })),

      toggleStatusId: (statusId) =>
        set((state) => ({
          statusIds: state.statusIds.includes(statusId)
            ? state.statusIds.filter((id) => id !== statusId)
            : [...state.statusIds, statusId],
        })),

      toggleSection: (section) =>
        set((state) => ({
          settings: {
            ...state.settings,
            visibleSections: {
              ...state.settings.visibleSections,
              [section]: !state.settings.visibleSections[section],
            },
          },
        })),

      setChartType: (chart, type) =>
        set((state) => ({
          settings: {
            ...state.settings,
            chartTypes: {
              ...state.settings.chartTypes,
              [chart]: type,
            },
          },
        })),

      resetSettings: () => set({ settings: defaultSettings }),

      setSelectedModules: (modules) =>
        set({ selectedModules: modules.length > 0 ? modules : ALL_MODULES }),

      setModuleOrder: (order) =>
        set((state) => {
          // Garante que todos os módulos novos (não persistidos) sejam anexados
          const merged = [
            ...order.filter((m) => ALL_MODULES.includes(m)),
            ...ALL_MODULES.filter((m) => !order.includes(m)),
          ];
          return { moduleOrder: merged };
        }),

      resetModuleOrder: () => set({ moduleOrder: ALL_MODULES }),

      setRescueConfig: ({ slaHours, stuckDays }) =>
        set({ rescueSlaHours: slaHours, rescueStuckDays: stuckDays }),

      setCrossChart: (config) => set({ crossChart: config }),

      setAppChart: (appModule, config) =>
        set((state) => ({ appCharts: { ...state.appCharts, [appModule]: config } })),
    }),
    {
      name: "insights-storage",
      storage: createJSONStorage(() => localStorage),
      // Tudo que o usuário ajusta no relatório volta igual: filtros (inclusive o período),
      // Apps escolhidos, ordem, Gráfico Cruzado e gráficos de cada App.
      partialize: (state) => ({
        dateRange: {
          from: state.dateRange.from?.toISOString(),
          to: state.dateRange.to?.toISOString(),
        },
        crossChart: state.crossChart,
        appCharts: state.appCharts,
        settings: state.settings,
        trackingId: state.trackingId,
        organizationIds: state.organizationIds,
        hasChosenOrganizations: state.hasChosenOrganizations,
        tagIds: state.tagIds,
        statusIds: state.statusIds,
        memberIds: state.memberIds,
        workspaceIds: state.workspaceIds,
        selectedModules: state.selectedModules,
        moduleOrder: state.moduleOrder,
        rescueSlaHours: state.rescueSlaHours,
        rescueStuckDays: state.rescueStuckDays,
      }),
      onRehydrateStorage: () => (state) => {
        // O período volta do armazenamento como texto; vira Date de novo.
        if (state) {
          const storedRange = state.dateRange as unknown as { from?: string; to?: string } | undefined;
          state.dateRange = {
            from: storedRange?.from ? new Date(storedRange.from) : undefined,
            to: storedRange?.to ? new Date(storedRange.to) : undefined,
          };
          state.appCharts = state.appCharts ?? {};
        }
        // O persist faz merge RASO no topo: o `settings` de um usuário antigo
        // substitui `defaultSettings` inteiro, então chaves novas de seção
        // (statusConversion) ficariam `undefined` e o painel sumiria pra
        // sempre. Reintroduz os defaults por baixo do que foi persistido.
        if (state) {
          state.settings = {
            ...defaultSettings,
            ...state.settings,
            visibleSections: {
              ...defaultSettings.visibleSections,
              ...state.settings?.visibleSections,
            },
            chartTypes: {
              ...defaultSettings.chartTypes,
              ...state.settings?.chartTypes,
            },
          };
        }
        // Mescla módulos novos que ainda não estão na ordem persistida
        if (state) {
          const persistedOrder = state.moduleOrder ?? [];
          state.moduleOrder = [
            ...persistedOrder.filter((m) => ALL_MODULES.includes(m)),
            ...ALL_MODULES.filter((m) => !persistedOrder.includes(m)),
          ];
        }
      },
    },
  ),
);
