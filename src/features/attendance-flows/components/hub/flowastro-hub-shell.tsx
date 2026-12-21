"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { SidebarInset, SidebarTrigger } from "@/components/ui/sidebar";
import { cn } from "@/lib/utils";
import { CampanhasTopBarChips } from "@/features/campanhas/components/campanhas-top-bar";
import { useAttendanceHubOverview } from "../../hooks/use-attendance-hub";
import { FlowAstroHubNav, FlowAstroHubMobileNav } from "./flowastro-hub-nav";

// Central do atendimento (spec 0186): faixa de números no topo e menu lateral agrupado, como as Configurações da Meta.

export function FlowAstroHubShell({ children }: { children: React.ReactNode }) {
  return (
    <SidebarInset className="min-h-full">
      <FlowAstroTopBar />
      <div className="flex min-h-0 flex-1">
        <FlowAstroHubNav />
        <div className="min-w-0 flex-1">
          <div className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6 lg:px-8">
            <FlowAstroHubMobileNav />
            <main className="min-w-0">{children}</main>
          </div>
        </div>
      </div>
    </SidebarInset>
  );
}

const CHIP_CLASS =
  "flex min-w-0 flex-1 flex-col items-start rounded-full bg-white/10 px-3 py-1 text-left leading-tight sm:flex-none sm:px-4";

function FlowAstroTopBar() {
  const pathname = usePathname();
  const isCampaigns = pathname.startsWith("/flowastro/campanhas");
  return (
    <header className="sticky top-0 z-40 flex h-14 shrink-0 items-center gap-2 bg-brand-flowastro-deep px-3 text-white sm:px-4">
      <SidebarTrigger className="shrink-0 text-white hover:bg-white/10 hover:text-white" />
      {isCampaigns ? <CampanhasTopBarChips /> : <HubChips />}
    </header>
  );
}

function HubChips() {
  const { data } = useAttendanceHubOverview();
  const attentionCount = data?.attention.length ?? 0;
  const chips = [
    { label: "Conversas nos fluxos hoje", value: data?.stats.runsToday },
    {
      label: "Fluxos ligados",
      value: data
        ? `${data.stats.activeFlowCount} de ${data.stats.flowCount}`
        : undefined,
    },
    {
      label: "Números conectados",
      value: data
        ? `${data.stats.connectedNumberCount} de ${data.stats.numberCount}`
        : undefined,
    },
  ];
  return (
    <div className="flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto">
      {chips.map((chip) => (
        <div key={chip.label} className={CHIP_CLASS}>
          <span className="truncate text-[10px] text-white/65">
            {chip.label}
          </span>
          <span className="text-sm font-bold tabular-nums">
            {chip.value ?? "–"}
          </span>
        </div>
      ))}
      <Link
        href="/flowastro"
        className={cn(CHIP_CLASS, "transition-colors hover:bg-white/15")}
      >
        <span className="truncate text-[10px] text-white/65">
          Pedem atenção
        </span>
        <span
          className={cn(
            "text-sm font-bold tabular-nums",
            attentionCount > 0 && "text-destructive",
          )}
        >
          {data ? attentionCount : "–"}
        </span>
      </Link>
    </div>
  );
}
