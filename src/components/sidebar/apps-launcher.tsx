"use client";

import { useState } from "react";
import { usePathname } from "next/navigation";
import { LayoutGrid } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { SidebarMenuButton, SidebarMenuItem, useSidebar } from "@/components/ui/sidebar";
import { cn } from "@/lib/utils";
import { ICON_MODE_BUTTON, ICON_MODE_LABEL } from "./icon-mode";
import { AppsPanelList, useMobileAppsPanel } from "./apps-panel";

/**
 * "Apps" do menu lateral: abre um segundo menu ao lado, com todos os apps.
 * Ao abrir, o menu lateral recolhe para o painel caber inteiro na tela —
 * no computador vira a faixa de ícones; no celular a gaveta fecha e o painel
 * ocupa o lugar dela.
 */
export function AppsLauncher() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const { isMobile, state, setOpen: setSidebarOpen, setOpenMobile } = useSidebar();
  const openMobileAppsPanel = useMobileAppsPanel((store) => store.setOpen);
  const isActive = pathname === "/apps" || pathname.startsWith("/apps/");

  const handleOpenChange = (nextOpen: boolean) => {
    if (nextOpen && isMobile) {
      setOpenMobile(false);
      openMobileAppsPanel(true);
      return;
    }
    if (nextOpen && state === "expanded") setSidebarOpen(false);
    setOpen(nextOpen);
  };

  return (
    <SidebarMenuItem>
      <Popover open={open && !isMobile} onOpenChange={handleOpenChange}>
        {/* Sem `tooltip`: ele embrulha o botão e o Popover perde a âncora. */}
        <PopoverTrigger asChild>
          <SidebarMenuButton
            aria-label="Apps"
            className={cn(
              ICON_MODE_BUTTON,
              (isActive || open) && "bg-sidebar-accent text-sidebar-accent-foreground",
            )}
          >
            <LayoutGrid />
            <span className={ICON_MODE_LABEL}>Apps</span>
          </SidebarMenuButton>
        </PopoverTrigger>

        {/* Altura cheia, como a faixa do menu ao lado: com muitos apps, um
            popover curto obrigava a rolar dentro de uma caixinha. */}
        <PopoverContent
          side="right"
          align="start"
          sideOffset={8}
          collisionPadding={0}
          className="flex h-dvh w-[15rem] max-w-[calc(100vw-5rem)] flex-col rounded-none border-y-0 p-2"
        >
          <AppsPanelList onNavigate={() => setOpen(false)} />
        </PopoverContent>
      </Popover>
    </SidebarMenuItem>
  );
}
