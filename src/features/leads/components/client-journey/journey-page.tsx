import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowLeftIcon } from "lucide-react";
import { cn } from "@/lib/utils";

// Moldura das telas do acompanhamento (spec 0193, RF-21). O leiaute responde à largura da área, não à da janela:
// com o menu lateral aberto, a tela do computador também pode ficar estreita.

export const JOURNEY_PANEL_CLASS = "overflow-hidden rounded-[20px] bg-card shadow-xs";

export function JourneyPage({
  title,
  backHref,
  backLabel,
  leading,
  actions,
  children,
}: {
  title: string;
  backHref?: string;
  backLabel?: string;
  leading?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="@container w-full">
      <div className="mx-auto w-full max-w-5xl px-3.5 py-4 @2xl:px-7 @2xl:py-7">
        {backHref && (
          <Link href={backHref} className="mb-1 inline-flex items-center gap-1 text-[13px] text-muted-foreground hover:text-foreground">
            <ArrowLeftIcon className="size-3.5" />
            {backLabel}
          </Link>
        )}
        <header className="mb-4 flex items-center gap-2 @2xl:mb-6">
          {leading}
          <h1 className="min-w-0 flex-1 truncate text-xl font-semibold tracking-tight @2xl:text-2xl">{title}</h1>
          {actions}
        </header>
        {children}
      </div>
    </div>
  );
}

export function JourneySectionTitle({ children, hint, action, className }: { children: ReactNode; hint?: string; action?: ReactNode; className?: string }) {
  return (
    <div className={cn("mt-7 mb-2.5 flex min-h-8 items-center gap-2", className)}>
      <h2 className="text-[15px] font-semibold">{children}</h2>
      {hint && <span className="hidden text-[13px] text-muted-foreground @2xl:inline">{hint}</span>}
      {action && <div className="ml-auto">{action}</div>}
    </div>
  );
}
