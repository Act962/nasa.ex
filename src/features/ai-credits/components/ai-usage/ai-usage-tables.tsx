"use client";

import Link from "next/link";
import { ChevronRightIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatTokens } from "@/features/ai-credits/lib/format-ai-credits";
import { formatBrl } from "@/features/ia/lib/format-brl";
import type {
  AiUsageAppRow,
  AiUsageFunctionRow,
  AiUsageModelRow,
  AiUsageOrganizationRow,
  AiUsagePersonRow,
} from "@/features/ai-credits/lib/ai-usage-dashboard-types";
import { AiProviderLabel } from "./ai-provider-label";

/** Blocos de ranking e quebra do dashboard "Uso de IA" (spec 0155, RF-6 a RF-8). */


function sharePercent(part: number, total: number): string {
  if (total <= 0) return "0%";
  return `${((part / total) * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;
}

export function UsageCard({ title, description, children, className }: { title: string; description?: string; children: React.ReactNode; className?: string }) {
  return (
    <section className={cn("flex min-w-0 flex-col gap-3 rounded-[24px] border bg-card p-5", className)}>
      <div>
        <h2 className="text-sm font-semibold">{title}</h2>
        {description && <p className="text-xs text-muted-foreground">{description}</p>}
      </div>
      {children}
    </section>
  );
}

function EmptyRows() {
  return <p className="py-6 text-center text-xs text-muted-foreground">Sem uso de IA neste período.</p>;
}

function ShareBar({ part, total }: { part: number; total: number }) {
  const widthPercent = total > 0 ? Math.max(2, (part / total) * 100) : 0;
  return (
    <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted">
      <div className="h-full rounded-full bg-primary/70" style={{ width: `${widthPercent}%` }} />
    </div>
  );
}

export function OrganizationsTable({ rows, totalTokens, detailHref }: { rows: AiUsageOrganizationRow[]; totalTokens: number; detailHref: (organizationId: string) => string }) {
  if (rows.length === 0) return <EmptyRows />;
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[560px] text-xs">
        <thead className="text-left text-muted-foreground">
          <tr className="border-b">
            <th className="py-2 font-medium">Empresa</th>
            <th className="py-2 text-right font-medium">Tokens</th>
            <th className="py-2 text-right font-medium">Custo</th>
            <th className="py-2 text-right font-medium">Cobrado</th>
            <th className="py-2 text-right font-medium">Chamadas</th>
            <th className="py-2 pl-3 font-medium">Mais usa</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.organizationId} className="border-b last:border-0 hover:bg-muted/40">
              <td className="py-2 pr-2">
                <Link href={detailHref(row.organizationId)} className="group inline-flex items-center gap-1 font-medium hover:underline">
                  {row.name}
                  <ChevronRightIcon className="size-3.5 text-muted-foreground group-hover:text-foreground" />
                </Link>
                <span className="block text-[11px] text-muted-foreground">{sharePercent(row.totalTokens, totalTokens)} dos tokens</span>
              </td>
              <td className="py-2 text-right tabular-nums">{formatTokens(row.totalTokens)}</td>
              <td className="py-2 text-right tabular-nums">{formatBrl(row.costBrl)}</td>
              <td className="py-2 text-right tabular-nums">{formatBrl(row.revenueBrl)}</td>
              <td className="py-2 text-right tabular-nums">{row.calls.toLocaleString("pt-BR")}</td>
              <td className="py-2 pl-3 text-muted-foreground">{row.topApp ?? "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function AppsList({ rows, totalTokens }: { rows: AiUsageAppRow[]; totalTokens: number }) {
  if (rows.length === 0) return <EmptyRows />;
  return (
    <ul className="space-y-3 text-xs">
      {rows.map((row) => (
        <li key={row.app}>
          <div className="flex justify-between gap-3">
            <span className="font-medium">{row.app}</span>
            <span className="tabular-nums text-muted-foreground">
              {formatTokens(row.totalTokens)} · {formatBrl(row.costBrl)} · {sharePercent(row.totalTokens, totalTokens)}
            </span>
          </div>
          <ShareBar part={row.totalTokens} total={totalTokens} />
        </li>
      ))}
    </ul>
  );
}

export function FunctionsTable({ rows, totalTokens }: { rows: AiUsageFunctionRow[]; totalTokens: number }) {
  if (rows.length === 0) return <EmptyRows />;
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[480px] text-xs">
        <thead className="text-left text-muted-foreground">
          <tr className="border-b">
            <th className="py-2 font-medium">Função</th>
            <th className="py-2 text-right font-medium">Tokens</th>
            <th className="py-2 text-right font-medium">Custo</th>
            <th className="py-2 text-right font-medium">Chamadas</th>
            <th className="py-2 text-right font-medium">Parte</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.key} className="border-b last:border-0">
              <td className="py-2 pr-2">
                <span className="font-medium">{row.label}</span>
                <span className="block text-[11px] text-muted-foreground">{row.app}</span>
              </td>
              <td className="py-2 text-right tabular-nums">{formatTokens(row.totalTokens)}</td>
              <td className="py-2 text-right tabular-nums" title={row.hasUnpricedUsage ? "Parte do uso não tem preço conhecido" : undefined}>
                {formatBrl(row.costBrl)}
                {row.hasUnpricedUsage && <span className="text-warning">*</span>}
              </td>
              <td className="py-2 text-right tabular-nums">{row.calls.toLocaleString("pt-BR")}</td>
              <td className="py-2 text-right tabular-nums text-muted-foreground">{sharePercent(row.totalTokens, totalTokens)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function ModelsTable({ rows, totalTokens }: { rows: AiUsageModelRow[]; totalTokens: number }) {
  if (rows.length === 0) return <EmptyRows />;
  return (
    <ul className="space-y-3 text-xs">
      {rows.map((row) => (
        <li key={row.key}>
          <div className="flex justify-between gap-3">
            <span>
              <AiProviderLabel provider={row.provider} className="font-medium" />
              <span className="text-muted-foreground"> · {row.modelId}</span>
              <span
                className={cn(
                  "ml-2 rounded-full border px-1.5 py-px text-[10px]",
                  row.keySource === "platform" ? "text-muted-foreground" : "border-info/40 bg-info/10 text-info",
                )}
              >
                {row.keySource === "platform" ? "plataforma" : "chave da empresa"}
              </span>
            </span>
            <span className="shrink-0 tabular-nums text-muted-foreground">
              {formatTokens(row.totalTokens)} · {formatBrl(row.costBrl)}
            </span>
          </div>
          <ShareBar part={row.totalTokens} total={totalTokens} />
        </li>
      ))}
    </ul>
  );
}

export function PeopleTable({ rows, nameHeader }: { rows: AiUsagePersonRow[]; nameHeader: string }) {
  if (rows.length === 0) return <EmptyRows />;
  return (
    <table className="w-full text-xs">
      <thead className="text-left text-muted-foreground">
        <tr className="border-b">
          <th className="py-2 font-medium">{nameHeader}</th>
          <th className="py-2 text-right font-medium">Tokens</th>
          <th className="py-2 text-right font-medium">Custo</th>
          <th className="py-2 text-right font-medium">Chamadas</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.id ?? "none"} className="border-b last:border-0">
            <td className={cn("py-2 pr-2", !row.id && "text-muted-foreground")}>{row.name}</td>
            <td className="py-2 text-right tabular-nums">{formatTokens(row.totalTokens)}</td>
            <td className="py-2 text-right tabular-nums">{formatBrl(row.costBrl)}</td>
            <td className="py-2 text-right tabular-nums">{row.calls.toLocaleString("pt-BR")}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
