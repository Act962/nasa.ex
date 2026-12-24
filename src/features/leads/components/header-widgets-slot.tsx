"use client";

import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

// No celular, os selos de pontos, Stars e plano só aparecem em Planos (Configurações › Assinatura).
// No Início eles vêm do cabeçalho próprio da home.
const MOBILE_WIDGET_PATHS = ["/settings/billing"];

export function HeaderWidgetsSlot({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isVisibleOnMobile = MOBILE_WIDGET_PATHS.some((path) => pathname?.startsWith(path));
  return <div className={cn("items-center gap-2", isVisibleOnMobile ? "flex" : "hidden sm:flex")}>{children}</div>;
}
