"use client";

import { cn } from "@/lib/utils";

// Peças visuais compartilhadas pela lista e pelo detalhe do App Webhooks (spec 0176).

type EndpointState = { isActive: boolean; disabledReason: string | null; errorRate?: number | null };

const TONE_CLASSES = {
  success: "border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
  warning: "border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-400",
  danger: "border-red-500/30 bg-red-500/10 text-red-600 dark:text-red-400",
  muted: "border-border bg-muted/40 text-muted-foreground",
} as const;

export function ToneBadge({ tone, children, title }: { tone: keyof typeof TONE_CLASSES; children: React.ReactNode; title?: string }) {
  return (
    <span title={title} className={cn("inline-flex items-center whitespace-nowrap rounded-md border px-1.5 py-0.5 text-[11px] font-medium", TONE_CLASSES[tone])}>
      {children}
    </span>
  );
}

/** Ativo, Falhando (mais da metade das entregas da semana com erro) ou Desativado. */
export function EndpointStateBadge({ endpoint }: { endpoint: EndpointState }) {
  if (!endpoint.isActive) {
    return (
      <ToneBadge tone={endpoint.disabledReason ? "danger" : "muted"} title={endpoint.disabledReason ?? undefined}>
        {endpoint.disabledReason ? "Desligado por falhas" : "Desativado"}
      </ToneBadge>
    );
  }
  if (endpoint.errorRate !== undefined && endpoint.errorRate !== null && endpoint.errorRate >= 0.5) {
    return <ToneBadge tone="warning">Falhando</ToneBadge>;
  }
  return <ToneBadge tone="success">Ativo</ToneBadge>;
}

type DeliveryStatus = "PENDING" | "SUCCEEDED" | "RETRYING" | "FAILED";

export function DeliveryStatusBadge({ status, responseStatus, attempts }: { status: DeliveryStatus; responseStatus: number | null; attempts: number }) {
  if (status === "SUCCEEDED") return <ToneBadge tone="success">{responseStatus ?? 200}</ToneBadge>;
  if (status === "RETRYING") return <ToneBadge tone="warning" title="Tentando de novo">⟳ {attempts}/7</ToneBadge>;
  if (status === "PENDING") return <ToneBadge tone="muted">Pendente</ToneBadge>;
  return <ToneBadge tone="danger">{responseStatus ?? "Erro"}</ToneBadge>;
}

export function DeliverySparkline({ daily }: { daily: { day: string; total: number; failed: number }[] }) {
  const highest = Math.max(1, ...daily.map((point) => point.total));
  return (
    <div className="flex h-5 items-end gap-0.5" aria-hidden>
      {daily.map((point) => (
        <span
          key={point.day}
          title={`${point.day}: ${point.total} entregas, ${point.failed} com erro`}
          className={cn("w-1 rounded-[1px]", point.failed > point.total / 2 ? "bg-destructive" : "bg-primary", point.total === 0 && "bg-muted")}
          style={{ height: `${Math.max(12, (point.total / highest) * 100)}%` }}
        />
      ))}
    </div>
  );
}

export function formatDurationMs(durationMs: number | null): string {
  if (durationMs === null) return "—";
  return durationMs >= 1000 ? `${(durationMs / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} s` : `${durationMs} ms`;
}
