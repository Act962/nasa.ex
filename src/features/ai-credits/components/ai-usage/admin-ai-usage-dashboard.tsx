"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowLeftIcon, InfoIcon } from "lucide-react";
import { OrbitaSpinner } from "@/components/orbita-spinner";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { PeriodPicker } from "@/features/whatsapp-analytics/components/period-picker";
import { useAdminAiUsageDashboard } from "@/features/ai-credits/hooks/use-admin-ai-usage";
import { formatTokens, formatUsd } from "@/features/ai-credits/lib/format-ai-credits";
import { formatBrl } from "@/features/ia/lib/format-brl";
import {
  AI_USAGE_PERIOD_LABELS,
  formatDayLabel,
  percentChange,
  presetRange,
  toCalendarDay,
  type AiUsagePeriodPreset,
} from "@/features/ai-credits/lib/ai-usage-period";
import type { AiUsageGranularity, AiUsageKeyFilter } from "@/features/ai-credits/lib/ai-usage-dashboard-types";
import { AiProviderLabel } from "./ai-provider-label";
import { AiUsageChart, type AiUsageChartMetric } from "./ai-usage-chart";
import { AppsList, FunctionsTable, ModelsTable, OrganizationsTable, PeopleTable, UsageCard } from "./ai-usage-tables";

/** Dashboard "Uso de IA" do Admin (spec 0155): visão de todas as empresas ou o detalhe de uma (RF-8). */

const ALL_OPTION = "all";
const PRESET_ORDER: Exclude<AiUsagePeriodPreset, "custom">[] = ["today", "7d", "30d", "month"];
const KEY_FILTER_LABELS: Record<AiUsageKeyFilter, string> = { all: "Todas as chaves", platform: "Chave da plataforma", organization: "Chave da empresa" };

function ChangeBadge({ current, previous, invertColors = false }: { current: number; previous: number; invertColors?: boolean }) {
  const change = percentChange(current, previous);
  if (change === null) return <span className="text-[11px] text-muted-foreground">sem uso no período anterior</span>;
  const isUp = change >= 0;
  const isGood = invertColors ? !isUp : isUp;
  return (
    <span className={cn("text-[11px] font-medium", isGood ? "text-success" : "text-destructive")}>
      {isUp ? "+" : ""}
      {change.toLocaleString("pt-BR", { maximumFractionDigits: 0 })}% vs período anterior
    </span>
  );
}

function MetricCard({ label, value, detail }: { label: string; value: string; detail: React.ReactNode }) {
  return (
    <div className="rounded-2xl bg-muted/50 p-4">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 text-2xl font-bold tabular-nums">{value}</p>
      <div className="mt-0.5">{detail}</div>
    </div>
  );
}

function SegmentedButtons<Value extends string>({ value, options, onChange }: { value: Value; options: { value: Value; label: string }[]; onChange: (value: Value) => void }) {
  return (
    <div className="inline-flex rounded-full bg-muted p-0.5">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          onClick={() => onChange(option.value)}
          aria-pressed={value === option.value}
          className={cn(
            "h-7 rounded-full px-3 text-xs transition-colors",
            value === option.value ? "bg-background font-medium shadow-sm" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

export function AdminAiUsageDashboard({
  organizationId = null,
  initialFromDay,
  initialToDay,
}: {
  organizationId?: string | null;
  initialFromDay?: string;
  initialToDay?: string;
}) {
  const defaultRange = presetRange("30d");
  const [preset, setPreset] = useState<AiUsagePeriodPreset>(initialFromDay ? "custom" : "30d");
  const [range, setRange] = useState({ fromDay: initialFromDay ?? defaultRange.fromDay, toDay: initialToDay ?? defaultRange.toDay });
  const [granularity, setGranularity] = useState<AiUsageGranularity>("day");
  const [metric, setMetric] = useState<AiUsageChartMetric>("tokens");
  const [app, setApp] = useState<string>(ALL_OPTION);
  const [provider, setProvider] = useState<string>(ALL_OPTION);
  const [keyFilter, setKeyFilter] = useState<AiUsageKeyFilter>("all");

  const { data: dashboard, isLoading, isFetching, error } = useAdminAiUsageDashboard({
    ...range,
    granularity,
    organizationId,
    app: app === ALL_OPTION ? null : app,
    provider: provider === ALL_OPTION ? null : provider,
    keyFilter,
  });

  const choosePreset = (nextPreset: Exclude<AiUsagePeriodPreset, "custom">) => {
    setPreset(nextPreset);
    setRange(presetRange(nextPreset));
  };

  const detailHref = (targetOrganizationId: string) => `/admin/ai-credits/${targetOrganizationId}?from=${range.fromDay}&to=${range.toDay}`;
  const organizationName = organizationId ? (dashboard?.organizationName ?? "Empresa") : null;

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          {organizationId && (
            <Link href="/admin/ai-credits?tab=uso" className="mb-1 inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
              <ArrowLeftIcon className="size-3.5" />
              Todas as empresas
            </Link>
          )}
          <h1 className="text-xl font-bold">{organizationName ? `Uso de IA · ${organizationName}` : "Uso de IA"}</h1>
          <p className="text-xs text-muted-foreground">
            {formatDayLabel(range.fromDay, true)} a {formatDayLabel(range.toDay, true)}, horário de Brasília. Mostra o que foi registrado em cada chamada de IA.
          </p>
        </div>
        {isFetching && !isLoading && <OrbitaSpinner className="size-4 text-muted-foreground" />}
      </header>

      <div className="flex flex-wrap items-center gap-2">
        {PRESET_ORDER.map((presetOption) => (
          <Button key={presetOption} size="sm" variant={preset === presetOption ? "default" : "outline"} className="h-8 text-xs" onClick={() => choosePreset(presetOption)}>
            {AI_USAGE_PERIOD_LABELS[presetOption]}
          </Button>
        ))}
        <PeriodPicker
          value={{ from: new Date(`${range.fromDay}T12:00:00`), to: new Date(`${range.toDay}T12:00:00`) }}
          onChange={(nextRange) => {
            setPreset("custom");
            setRange({ fromDay: toCalendarDay(nextRange.from), toDay: toCalendarDay(nextRange.to) });
          }}
        />
      </div>

      <div className="flex flex-wrap gap-2">
        <Select value={app} onValueChange={setApp}>
          <SelectTrigger className="h-8 w-48 text-xs">
            <SelectValue placeholder="App" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL_OPTION}>Todos os apps</SelectItem>
            {(dashboard?.availableApps ?? []).map((appOption) => (
              <SelectItem key={appOption} value={appOption}>
                {appOption}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={provider} onValueChange={setProvider}>
          <SelectTrigger className="h-8 w-40 text-xs">
            <SelectValue placeholder="IA" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL_OPTION}>Todas as IAs</SelectItem>
            {(dashboard?.availableProviders ?? []).map((providerOption) => (
              <SelectItem key={providerOption} value={providerOption}>
                <AiProviderLabel provider={providerOption} />
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={keyFilter} onValueChange={(value) => setKeyFilter(value as AiUsageKeyFilter)}>
          <SelectTrigger className="h-8 w-48 text-xs">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {(Object.keys(KEY_FILTER_LABELS) as AiUsageKeyFilter[]).map((keyOption) => (
              <SelectItem key={keyOption} value={keyOption}>
                {KEY_FILTER_LABELS[keyOption]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {error && <p className="rounded-2xl border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive">{error.message}</p>}

      {isLoading || !dashboard ? (
        !error && (
          <div className="grid place-items-center rounded-[24px] border bg-card p-16">
            <OrbitaSpinner className="size-6 text-muted-foreground" />
          </div>
        )
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <MetricCard
              label="Tokens"
              value={formatTokens(dashboard.totals.totalTokens)}
              detail={<ChangeBadge current={dashboard.totals.totalTokens} previous={dashboard.previousTotals.totalTokens} invertColors />}
            />
            <MetricCard
              label="Custo para a plataforma"
              value={formatBrl(dashboard.totals.platformCostBrl)}
              detail={
                <span className="text-[11px] text-muted-foreground">
                  {formatUsd(dashboard.totals.platformCostBrl / dashboard.usdToBrlRate)}
                  {dashboard.totals.costBrl > dashboard.totals.platformCostBrl &&
                    ` · ${formatBrl(dashboard.totals.costBrl - dashboard.totals.platformCostBrl)} nas chaves das empresas`}
                </span>
              }
            />
            <MetricCard
              label="Cobrado em Stars"
              value={formatBrl(dashboard.totals.revenueBrl)}
              detail={
                dashboard.totals.platformRevenueBrl > 0 ? (
                  <span className={cn("text-[11px]", dashboard.totals.platformRevenueBrl < dashboard.totals.platformCostBrl ? "text-destructive" : "text-muted-foreground")}>
                    {dashboard.totals.platformRevenueBrl < dashboard.totals.platformCostBrl ? "custo maior que o cobrado · " : ""}
                    margem na chave da plataforma{" "}
                    {(((dashboard.totals.platformRevenueBrl - dashboard.totals.platformCostBrl) / dashboard.totals.platformRevenueBrl) * 100).toLocaleString("pt-BR", { maximumFractionDigits: 0 })}%
                  </span>
                ) : (
                  <span className="text-[11px] text-muted-foreground">nada cobrado no período</span>
                )
              }
            />
            <MetricCard
              label={organizationId ? "Chamadas de IA" : "Empresas que usaram"}
              value={(organizationId ? dashboard.totals.calls : dashboard.totals.activeOrganizations).toLocaleString("pt-BR")}
              detail={
                organizationId ? (
                  <ChangeBadge current={dashboard.totals.calls} previous={dashboard.previousTotals.calls} invertColors />
                ) : (
                  <span className="text-[11px] text-muted-foreground">{dashboard.totals.calls.toLocaleString("pt-BR")} chamadas</span>
                )
              }
            />
          </div>

          {dashboard.totals.hasUnpricedUsage && (
            <p className="flex items-center gap-2 text-xs text-muted-foreground">
              <InfoIcon className="size-3.5 shrink-0" />
              Parte do uso não tem preço conhecido (voz por minuto, por exemplo): o custo mostrado é parcial. Funções marcadas com * na tabela.
            </p>
          )}

          <UsageCard title={granularity === "day" ? "Uso por dia" : "Uso por semana"} description="Empilhado por app. As cinco maiores têm cor própria.">
            <div className="flex flex-wrap gap-2">
              <SegmentedButtons
                value={metric}
                onChange={setMetric}
                options={[
                  { value: "tokens", label: "Tokens" },
                  { value: "cost", label: "Custo" },
                ]}
              />
              <SegmentedButtons
                value={granularity}
                onChange={setGranularity}
                options={[
                  { value: "day", label: "Dia" },
                  { value: "week", label: "Semana" },
                ]}
              />
            </div>
            {dashboard.series.length > 0 ? (
              <AiUsageChart series={dashboard.series} apps={dashboard.apps} metric={metric} />
            ) : (
              <p className="py-12 text-center text-xs text-muted-foreground">Sem uso de IA neste período.</p>
            )}
          </UsageCard>

          {!organizationId && (
            <UsageCard title="Empresas que mais usam" description="Clique numa empresa para ver o detalhe dela no mesmo período.">
              <OrganizationsTable rows={dashboard.organizations} totalTokens={dashboard.totals.totalTokens} detailHref={detailHref} />
            </UsageCard>
          )}

          {organizationId && (
            <div className="grid gap-4 lg:grid-cols-2">
              <UsageCard title="Quem usou" description="Usuários que acionaram a IA. Automações e atendimento aparecem como sistema.">
                <PeopleTable rows={dashboard.users} nameHeader="Usuário" />
              </UsageCard>
              <UsageCard title="Em quais funis" description="Uso ligado a um funil (atendimento, Gatilhos, assistente do tracking).">
                <PeopleTable rows={dashboard.trackings} nameHeader="Funil" />
              </UsageCard>
            </div>
          )}

          <div className="grid gap-4 lg:grid-cols-[3fr_2fr]">
            <UsageCard title="Por função" description="O que gerou o uso dentro de cada app.">
              <FunctionsTable rows={dashboard.functions} totalTokens={dashboard.totals.totalTokens} />
            </UsageCard>
            <div className="flex min-w-0 flex-col gap-4">
              <UsageCard title="Por app">
                <AppsList rows={dashboard.apps} totalTokens={dashboard.totals.totalTokens} />
              </UsageCard>
              <UsageCard title="Por IA e modelo" description="Chave da empresa: custo estimado pelos tokens, pago pela própria empresa.">
                <ModelsTable rows={dashboard.models} totalTokens={dashboard.totals.totalTokens} />
              </UsageCard>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
