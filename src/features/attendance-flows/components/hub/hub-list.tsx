import type { ComponentType, ReactNode } from "react";
import { cn } from "@/lib/utils";

// Peças da central do FlowAstro (spec 0186), no desenho da lista dos Gatilhos Automáticos.

export type HubTone = "info" | "success" | "warning" | "destructive" | "muted";

const ICON_TONE: Record<HubTone, string> = {
  info: "bg-info/15 text-info",
  success: "bg-success/15 text-success",
  warning: "bg-warning/15 text-warning",
  destructive: "bg-destructive/15 text-destructive",
  muted: "bg-muted text-muted-foreground",
};

export function HubSection({ title, count, action, children }: { title: string; count?: number; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="rounded-3xl border bg-card px-4 pb-1 pt-3 sm:px-5">
      <div className="flex items-center justify-between gap-3 pb-1">
        <h2 className="text-sm font-medium text-muted-foreground">
          {title}
          {count !== undefined && <span className="ml-1.5 tabular-nums">· {count}</span>}
        </h2>
        {action}
      </div>
      <ul className="divide-y">{children}</ul>
    </section>
  );
}

export function HubRow({
  icon: Icon,
  tone = "muted",
  title,
  detail,
  trailing,
}: {
  icon: ComponentType<{ className?: string }>;
  tone?: HubTone;
  title: ReactNode;
  detail?: ReactNode;
  trailing?: ReactNode;
}) {
  return (
    <li className="flex items-center gap-3 py-2.5">
      <span className={cn("grid size-8 shrink-0 place-items-center rounded-full", ICON_TONE[tone])}>
        <Icon className="size-4" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{title}</p>
        {detail && <p className="truncate text-xs text-muted-foreground">{detail}</p>}
      </div>
      {trailing && <div className="flex shrink-0 items-center gap-2">{trailing}</div>}
    </li>
  );
}

export function HubPill({ tone, children, className, title }: { tone: HubTone; children: ReactNode; className?: string; title?: string }) {
  return <span title={title} className={cn("rounded-full px-2.5 py-0.5 text-[11px] font-medium", ICON_TONE[tone], className)}>{children}</span>;
}

export function HubEmpty({ icon: Icon, title, description, action }: { icon: ComponentType<{ className?: string }>; title: string; description: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-3xl border border-dashed py-12 text-center">
      <Icon className="size-7 text-muted-foreground" />
      <p className="font-medium">{title}</p>
      <p className="max-w-md text-sm text-muted-foreground">{description}</p>
      {action}
    </div>
  );
}

export function HubHeader({ title, description, action }: { title: string; description: string; action?: ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-start justify-between gap-4">
      <div>
        <h1 className="text-xl font-semibold">{title}</h1>
        <p className="max-w-2xl text-sm text-muted-foreground">{description}</p>
      </div>
      {action}
    </div>
  );
}
