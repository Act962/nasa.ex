"use client";

import Link from "next/link";
import { AlarmClockIcon, CheckCircle2Icon, MessageCircleIcon, SendIcon, SmartphoneIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { formatPhoneWithCountry } from "@/utils/format-phone";
import { useAttendanceHubOverview } from "../../hooks/use-attendance-hub";
import { HubEmpty, HubPill, HubRow, HubSection, type HubTone } from "./hub-list";

// Resumo da central do FlowAstro (spec 0186, RF-2): o que pede atenção e o que está ligado em cada número.

type Overview = NonNullable<ReturnType<typeof useAttendanceHubOverview>["data"]>;
type AttentionItem = Overview["attention"][number];

const ATTENTION_VIEW: Record<AttentionItem["kind"], { icon: typeof SmartphoneIcon; tone: HubTone; action: string }> = {
  number_disconnected: { icon: SmartphoneIcon, tone: "destructive", action: "Reconectar" },
  campaign_failed: { icon: SendIcon, tone: "warning", action: "Ver campanha" },
  follow_up_failed: { icon: AlarmClockIcon, tone: "warning", action: "Ver lead" },
};

function attentionHref(item: AttentionItem): string {
  if (item.kind === "number_disconnected") return `/tracking/${item.trackingId}/settings?tab=instance`;
  if (item.kind === "campaign_failed") return `/flowastro/campanhas/${item.id}`;
  return `/contatos/${item.leadId}`;
}

export function HubSummary() {
  const { data, isLoading } = useAttendanceHubOverview();
  if (isLoading || !data) {
    return (
      <div className="flex justify-center py-16">
        <Spinner />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {data.attention.length === 0 ? (
        <HubEmpty icon={CheckCircle2Icon} title="Tudo em ordem" description="Nenhum número desconectado, campanha com falha ou retorno do lead com erro." />
      ) : (
        <HubSection title="Pede atenção" count={data.attention.length}>
          {data.attention.map((item) => {
            const view = ATTENTION_VIEW[item.kind];
            return (
              <HubRow
                key={`${item.kind}-${item.id}`}
                icon={view.icon}
                tone={view.tone}
                title={item.title}
                detail={item.detail}
                trailing={
                  <Button asChild size="sm" variant={item.kind === "number_disconnected" ? "default" : "outline"} className="h-8 rounded-full">
                    <Link href={attentionHref(item)}>{view.action}</Link>
                  </Button>
                }
              />
            );
          })}
        </HubSection>
      )}

      <HubSection
        title="Seus números"
        count={data.numbers.length}
        action={
          <Link href="/flowastro/numeros" className="text-xs text-muted-foreground hover:text-foreground">
            Ver todos
          </Link>
        }
      >
        {data.numbers.length === 0 && <p className="py-4 text-sm text-muted-foreground">Nenhum número conectado ainda.</p>}
        {data.numbers.map((number) => (
          <HubRow
            key={number.id}
            icon={MessageCircleIcon}
            tone={number.isConnected ? "success" : "destructive"}
            title={`${number.trackingName} · ${formatPhoneWithCountry(number.phoneNumber) || "sem número"}${number.isOfficial ? " · oficial" : ""}`}
            detail={describeNumber(number)}
            trailing={<HubPill tone={number.isConnected ? "success" : "destructive"}>{number.isConnected ? "conectado" : "desconectado"}</HubPill>}
          />
        ))}
      </HubSection>

      <div className={data.stats.activeCampaigns === null ? "grid gap-3" : "grid gap-3 sm:grid-cols-2"}>
        <Link href="/flowastro/lembretes/retornos" className="rounded-3xl border bg-card px-5 py-4 transition-colors hover:bg-muted/40">
          <p className="text-xs text-muted-foreground">Retornos do lead programados</p>
          <p className="text-2xl font-semibold tabular-nums">{data.stats.scheduledFollowUps}</p>
        </Link>
        {data.stats.activeCampaigns !== null && (
          <Link href="/flowastro/campanhas?lista=1" className="rounded-3xl border bg-card px-5 py-4 transition-colors hover:bg-muted/40">
            <p className="text-xs text-muted-foreground">Campanhas enviando ou programadas</p>
            <p className="text-2xl font-semibold tabular-nums">{data.stats.activeCampaigns}</p>
          </Link>
        )}
      </div>
    </div>
  );
}

function describeNumber(number: Overview["numbers"][number]): string {
  const parts = number.activeFlows.map((flow) => flow.name);
  if (number.isAiActive) parts.push("IA do atendimento");
  return parts.length > 0 ? parts.join(" · ") : "Nenhum fluxo ligado e IA desligada";
}
