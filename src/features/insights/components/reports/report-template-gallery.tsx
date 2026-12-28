"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  BarChart3,
  CalendarRange,
  LayoutGrid,
  Sparkles,
} from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { useInsightsStore } from "../../context/use-insights";
import { useAppliedTemplateStore } from "../../context/use-applied-template";
import type { AppModule } from "../../types";
import { MODULE_DEFS } from "../app-selector";
import {
  REPORT_TEMPLATES,
  TEMPLATE_PERIOD_LABELS,
  buildTemplateCrossChart,
  resolveTemplatePeriod,
  type ReportTemplate,
} from "../../lib/report-templates";

type GalleryFilter = "todos" | "geral" | AppModule;

/** Modelos com tela própria (análises que não cabem na Visão Geral). */
const DEDICATED_TEMPLATES = [
  {
    href: "/insights/relatorios/trafego-meta",
    group: "integrations" as const,
    title: "Análise de desempenho — Tráfego Meta",
    description:
      "KPIs gerais, comparação com o período anterior, quebra por campanha e anúncios em destaque.",
    icon: BarChart3,
  },
  {
    href: "/insights/relatorios/consumo-ia",
    group: "stars" as const,
    title: "Consumo de IA",
    description:
      "Gasto com IA por dia, por recurso e por modelo, separando a chave própria do que foi cobrado em Stars.",
    icon: Sparkles,
  },
];

function moduleDef(appModule: AppModule) {
  return MODULE_DEFS.find((definition) => definition.id === appModule);
}

export function ReportTemplateGallery() {
  const router = useRouter();
  const [filter, setFilter] = useState<GalleryFilter>("todos");
  const setSelectedModules = useInsightsStore(
    (state) => state.setSelectedModules,
  );
  const setDateRange = useInsightsStore((state) => state.setDateRange);
  const setCrossChart = useInsightsStore((state) => state.setCrossChart);
  const setTagIds = useInsightsStore((state) => state.setTagIds);
  const setStatusIds = useInsightsStore((state) => state.setStatusIds);
  const setMemberIds = useInsightsStore((state) => state.setMemberIds);
  const setAppliedTemplate = useAppliedTemplateStore(
    (state) => state.setTemplateId,
  );

  const appFilters = useMemo(() => {
    const groups = new Set<AppModule>();
    for (const template of REPORT_TEMPLATES)
      if (template.group !== "geral") groups.add(template.group);
    for (const template of DEDICATED_TEMPLATES) groups.add(template.group);
    return MODULE_DEFS.filter((definition) => groups.has(definition.id));
  }, []);

  const visibleTemplates = REPORT_TEMPLATES.filter(
    (template) => filter === "todos" || template.group === filter,
  );
  const visibleDedicated = DEDICATED_TEMPLATES.filter(
    (template) => filter === "todos" || template.group === filter,
  );

  const applyTemplate = (template: ReportTemplate) => {
    const range = resolveTemplatePeriod(template.period);
    setSelectedModules(template.modules);
    setDateRange(range);
    setCrossChart(buildTemplateCrossChart(template, range));
    // Filtros soltos de outra análise deixariam o modelo zerado.
    setTagIds([]);
    setStatusIds([]);
    setMemberIds([]);
    setAppliedTemplate(template.id);
    router.push("/insights");
  };

  const chipClass = (isActive: boolean) =>
    cn(
      "flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors",
      isActive
        ? "border-foreground bg-foreground text-background"
        : "bg-card hover:bg-accent",
    );

  return (
    <section className="space-y-4">
      <div>
        <h2 className="text-xl font-bold">Modelos</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Escolha um modelo: a Visão Geral abre com os apps, o período e o
          gráfico prontos, com os dados ao vivo da empresa. Ajuste o que quiser
          e salve o relatório.
        </p>
      </div>

      <div className="flex gap-2 overflow-x-auto pb-1">
        <button
          type="button"
          className={chipClass(filter === "todos")}
          onClick={() => setFilter("todos")}
        >
          <LayoutGrid className="size-3.5" /> Todos
        </button>
        <button
          type="button"
          className={chipClass(filter === "geral")}
          onClick={() => setFilter("geral")}
        >
          <Sparkles className="size-3.5" /> Gerais
        </button>
        {appFilters.map((definition) => {
          const Icon = definition.icon;
          return (
            <button
              key={definition.id}
              type="button"
              className={chipClass(filter === definition.id)}
              onClick={() => setFilter(definition.id)}
            >
              <Icon className="size-3.5" /> {definition.label}
            </button>
          );
        })}
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {visibleTemplates.map((template) => (
          <button
            key={template.id}
            type="button"
            onClick={() => applyTemplate(template)}
            className="group rounded-xl text-left focus:outline-none focus:ring-2 focus:ring-primary"
          >
            <Card className="h-full transition-colors group-hover:border-primary">
              <CardContent className="flex h-full flex-col gap-2 p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex flex-wrap gap-1">
                    {template.modules.map((appModule) => {
                      const definition = moduleDef(appModule);
                      if (!definition) return null;
                      const Icon = definition.icon;
                      return (
                        <span
                          key={appModule}
                          title={definition.label}
                          className={cn(
                            "rounded-lg p-1.5",
                            definition.bg,
                            definition.color,
                          )}
                        >
                          <Icon className="size-3.5" />
                        </span>
                      );
                    })}
                  </div>
                  <ArrowRight className="size-4 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" />
                </div>
                <h3 className="text-sm font-semibold">{template.title}</h3>
                <p className="flex-1 text-xs leading-relaxed text-muted-foreground">
                  {template.description}
                </p>
                <p className="flex items-center gap-1 text-[11px] text-muted-foreground">
                  <CalendarRange className="size-3" />{" "}
                  {TEMPLATE_PERIOD_LABELS[template.period]}
                </p>
              </CardContent>
            </Card>
          </button>
        ))}

        {visibleDedicated.map((template) => {
          const Icon = template.icon;
          return (
            <Link
              key={template.href}
              href={template.href}
              className="group rounded-xl focus:outline-none focus:ring-2 focus:ring-primary"
            >
              <Card className="h-full transition-colors group-hover:border-primary">
                <CardContent className="flex h-full flex-col gap-2 p-4">
                  <div className="flex items-start justify-between">
                    <span className="rounded-lg bg-info/10 p-1.5 text-info">
                      <Icon className="size-3.5" />
                    </span>
                    <ArrowRight className="size-4 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" />
                  </div>
                  <h3 className="text-sm font-semibold">{template.title}</h3>
                  <p className="flex-1 text-xs leading-relaxed text-muted-foreground">
                    {template.description}
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    Tela própria
                  </p>
                </CardContent>
              </Card>
            </Link>
          );
        })}
      </div>
    </section>
  );
}
