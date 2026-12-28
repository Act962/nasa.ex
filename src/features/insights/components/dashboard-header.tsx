"use client";

import { useState } from "react";
import {
  BookmarkPlusIcon,
  ExpandIcon,
  FullscreenIcon,
  Link2Icon,
  PinIcon,
  PinOffIcon,
  RefreshCwIcon,
  SettingsIcon,
} from "lucide-react";
import { useHeaderPin } from "../context/use-header-pin";
import { SettingsPanel } from "./settings-panel";
import type {
  AppModule,
  ChartType,
  DashboardSettings,
  DateRange,
} from "@/features/insights/types";
import { cn } from "@/lib/utils";
import { SharingInsights } from "./sharing-insight-modal";
import { useDashboardStore } from "../hooks/use-dashboard-store";
import { authClient } from "@/lib/auth-client";
import { useFullscreen } from "@/hooks/use-full-screen";
import { SaveReportModal } from "./reports/save-report-modal";
import { useAppliedTemplateStore } from "../context/use-applied-template";
import { findReportTemplate } from "../lib/report-templates";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { GUIDE_ANCHORS } from "@/features/astro-guides/lib/anchors";
import { OrbitaSpinner } from "@/components/orbita-spinner";

interface DashboardHeaderProps {
  settings: DashboardSettings;
  onToggleSection: (
    section: keyof DashboardSettings["visibleSections"],
  ) => void;
  onChartTypeChange: (
    chart: keyof DashboardSettings["chartTypes"],
    type: ChartType,
  ) => void;
  onReset: () => void;
  onRefresh: () => void;
  isLoading: boolean;
  filters?: {
    trackingId?: string;
    organizationIds: string[];
    tagIds: string[];
    dateRange: DateRange;
  };
  modules?: AppModule[];
  snapshotData?: Record<string, unknown>;
}

/**
 * Botões de ação do dashboard de Insights — pensados pra serem
 * renderizados dentro do `<InsightsSidebar actions={...}>`. Cada botão
 * usa ícone + Tooltip (no estado retraído da sidebar só o ícone aparece).
 *
 * O componente não tem mais o título "Insights" porque ele agora vive
 * no header da própria sidebar.
 */
export function DashboardHeader({
  settings,
  onToggleSection,
  onChartTypeChange,
  onReset,
  onRefresh,
  isLoading,
  filters,
  modules,
  snapshotData,
}: DashboardHeaderProps) {
  const [saveOpen, setSaveOpen] = useState(false);
  const store = useDashboardStore();
  const session = authClient.useSession();
  const { isFullscreen, toggleFullscreen } = useFullscreen();
  const isPinned = useHeaderPin((s) => s.isPinned);
  const togglePin = useHeaderPin((s) => s.toggle);
  const appliedTemplate = findReportTemplate(useAppliedTemplateStore((state) => state.templateId));

  return (
    <TooltipProvider delayDuration={200}>
      {/* `contents` deixa cada botão flutuar direto no flex container da
          sidebar (que decide layout coluna-coluna vs linha conforme retraído). */}
      <div className="contents">
        <ActionButton
          label="Salvar relatório"
          icon={<BookmarkPlusIcon className="size-4" />}
          onClick={() => setSaveOpen(true)}
          disabled={isLoading}
          isHighlighted
          guideAnchorId={GUIDE_ANCHORS.insightsSaveReportButton.id}
        />
        <SharingInsights
          filters={{
            trackingId: store.trackingId,
            organizationIds:
              store.organizationIds.length === 0
                ? [session.data?.session.activeOrganizationId]
                : store.organizationIds,
            tagIds: store.tagIds,
            dateRange: store.dateRange,
          }}
          settings={settings}
        >
          <ActionButton
            label="Compartilhar"
            icon={<Link2Icon className="size-4" />}
            disabled={isLoading}
          />
        </SharingInsights>
        <ActionButton
          label="Atualizar"
          icon={
            isLoading ? <OrbitaSpinner className="size-4" /> : <RefreshCwIcon className="size-4" />
          }
          onClick={onRefresh}
          disabled={isLoading}
        />
        <SettingsPanel
          trigger={<ActionButton label="Configurações" icon={<SettingsIcon className="size-4" />} />}
          settings={settings}
          onToggleSection={onToggleSection}
          onChartTypeChange={onChartTypeChange}
          onReset={onReset}
        />
        <ActionButton
          label={isPinned ? "Soltar filtros do topo" : "Fixar filtros no topo"}
          icon={
            isPinned ? (
              <PinOffIcon className="size-4" />
            ) : (
              <PinIcon className="size-4" />
            )
          }
          onClick={togglePin}
          disabled={isLoading}
        />
        <ActionButton
          label={isFullscreen ? "Sair da tela cheia" : "Modo tela cheia"}
          icon={
            isFullscreen ? (
              <FullscreenIcon className="size-4" />
            ) : (
              <ExpandIcon className="size-4" />
            )
          }
          onClick={toggleFullscreen}
          disabled={isLoading}
        />
        <SaveReportModal
          open={saveOpen}
          onOpenChange={setSaveOpen}
          defaultName={
            appliedTemplate
              ? `${appliedTemplate.title} — ${new Date().toLocaleDateString("pt-BR")}`
              : `Relatório ${new Date().toLocaleDateString("pt-BR")}`
          }
          filters={filters ?? store}
          modules={modules ?? []}
          snapshot={
            snapshotData ??
            { filters: filters ?? store, modules: modules ?? [] }
          }
        />
      </div>
    </TooltipProvider>
  );
}

type ActionButtonProps = Omit<React.ComponentProps<"button">, "children"> & {
  label: string;
  icon: React.ReactNode;
  /** Destaque da ação principal (Salvar relatório). */
  isHighlighted?: boolean;
  /** Âncora do guia do Astro (spec 0050). */
  guideAnchorId?: string;
};

// Mesmo desenho dos itens do menu da lateral: ícone + nome, um abaixo do outro.
// Com a lateral recolhida, fica só o ícone e o nome vai para o tooltip.
function ActionButton({ label, icon, isHighlighted, guideAnchorId, className, ...buttonProps }: ActionButtonProps) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          aria-label={label}
          data-guide={guideAnchorId}
          className={cn(
            "flex w-full items-center gap-2.5 rounded-md px-2 py-2 text-sm transition-colors disabled:pointer-events-none disabled:opacity-50",
            "group-data-[sidebar-collapsed=true]/insights-actions:w-auto group-data-[sidebar-collapsed=true]/insights-actions:justify-center",
            isHighlighted
              ? "bg-primary font-medium text-primary-foreground shadow-sm hover:bg-primary/90"
              : "text-muted-foreground hover:bg-muted hover:text-foreground",
            className,
          )}
          {...buttonProps}
        >
          <span className="shrink-0 [&_svg]:size-4">{icon}</span>
          <span className="truncate group-data-[sidebar-collapsed=true]/insights-actions:hidden">{label}</span>
        </button>
      </TooltipTrigger>
      <TooltipContent side="right">{label}</TooltipContent>
    </Tooltip>
  );
}
