"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowRight, ExternalLink } from "lucide-react";
import { create } from "zustand";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { APPS } from "@/features/apps/components/apps-data";
import { SIDEBAR_NAV_ITEMS } from "@/features/apps/lib/sidebar-items";
import { useCheckPermission } from "@/hooks/use-check-permission";
import { useSidebarPrefs, isItemVisible } from "@/hooks/use-sidebar-prefs";

/** Apps que dá para abrir direto — os de modal/sem rota ficam na página /apps. */
const LAUNCHABLE_APPS = APPS.filter(
  (app) => !app.hidden && app.href && (app.action === "internal" || app.action === "external"),
);

// No celular o painel vive fora da gaveta do menu: ela fecha ao abrir o painel
// e, fechada, desmonta o botão "Apps" — por isso o estado é global.
export const useMobileAppsPanel = create<{ isOpen: boolean; setOpen: (isOpen: boolean) => void }>((set) => ({
  isOpen: false,
  setOpen: (isOpen) => set({ isOpen }),
}));

/** Lista do painel "Apps do ÓRBITA", usada no popover do computador e no sheet do celular. */
export function AppsPanelList({ onNavigate }: { onNavigate: () => void }) {
  const pathname = usePathname();
  const { data: prefs } = useSidebarPrefs();

  // App que já está na faixa ao lado não se repete aqui: o painel existe para
  // alcançar o que NÃO está no menu.
  const { isAppHidden } = useCheckPermission();
  const apps = LAUNCHABLE_APPS.filter((app) => {
    if (isAppHidden(app.id)) return false;
    const navItem = app.sidebarKey
      ? SIDEBAR_NAV_ITEMS.find((item) => item.key === app.sidebarKey)
      : undefined;
    if (!navItem) return true;
    return !(
      navItem.alwaysVisible ||
      isItemVisible(prefs, `app:${navItem.key}`, navItem.defaultVisible)
    );
  });

  return (
    <>
      <p className="px-2 pb-2 pt-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        Apps do ÓRBITA
      </p>

      <div className="flex flex-1 flex-col gap-0.5 overflow-y-auto">
        {apps.map((app) => {
          // Ícone de traço, igual ao do menu lateral: a arte colorida é do card.
          const Icon = app.lineIcon;
          const isExternal = app.action === "external";
          const isCurrent =
            !isExternal &&
            app.href !== undefined &&
            (pathname === app.href || pathname.startsWith(`${app.href}/`));

          return (
            <Link
              key={app.id}
              href={app.href!}
              target={isExternal ? "_blank" : undefined}
              rel={isExternal ? "noopener noreferrer" : undefined}
              onClick={onNavigate}
              className={cn(
                "flex min-w-0 items-center gap-2 rounded-lg px-2 py-1.5 transition-colors hover:bg-accent",
                isCurrent && "bg-accent",
              )}
            >
              <span className="grid size-7 shrink-0 place-items-center rounded-lg text-muted-foreground">
                <Icon className="size-4" />
              </span>
              <span className="min-w-0 flex-1 truncate text-sm">{app.name}</span>
              {isExternal && <ExternalLink className="size-3 shrink-0 text-muted-foreground" />}
            </Link>
          );
        })}
      </div>

      <Link
        href="/apps"
        onClick={onNavigate}
        className="mt-1 flex items-center justify-between rounded-lg border-t px-2 pb-1 pt-2.5 text-xs text-muted-foreground transition-colors hover:text-foreground"
      >
        Ver todos e personalizar o menu
        <ArrowRight className="size-3.5" />
      </Link>
    </>
  );
}

/** Painel de apps do celular: ocupa o lugar do menu, que recolhe ao abri-lo. */
export function MobileAppsPanelSheet() {
  const { isOpen, setOpen } = useMobileAppsPanel();
  return (
    <Sheet open={isOpen} onOpenChange={setOpen}>
      <SheetContent side="left" className="flex w-[17rem] flex-col gap-0 p-2 pt-4">
        <SheetTitle className="sr-only">Apps do ÓRBITA</SheetTitle>
        <AppsPanelList onNavigate={() => setOpen(false)} />
      </SheetContent>
    </Sheet>
  );
}
