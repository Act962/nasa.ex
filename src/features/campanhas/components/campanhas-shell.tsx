"use client";

import { Suspense, type ComponentType } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { BarChart3, CircleHelp, LayoutTemplate, Lock, Mail, Send, Users } from "lucide-react";
import { cn } from "@/lib/utils";
import { useRegisterOrbitDock } from "@/components/orbit-dock/orbit-dock-store";
import { useSendingNumbers } from "../hooks/use-sending-numbers";

// Shell do app de Campanhas: no computador as seções ficam no menu lateral do FlowAstro (spec 0186);
// no celular, no dock em órbita.

export interface CampanhasNavItem {
  href: string;
  label: string;
  description: string;
  icon: ComponentType<{ className?: string }>;
  match: (pathname: string) => boolean;
}

const NAV: CampanhasNavItem[] = [
  {
    href: "/flowastro/campanhas/templates",
    label: "Modelos",
    description: "Templates aprovados",
    icon: LayoutTemplate,
    match: (path) => path.startsWith("/flowastro/campanhas/templates"),
  },
  {
    href: "/flowastro/campanhas/email-templates",
    label: "Modelos de email",
    description: "Disparo por email",
    icon: Mail,
    match: (path) => path.startsWith("/flowastro/campanhas/email-templates"),
  },
  {
    href: "/flowastro/campanhas/contatos",
    label: "Contatos",
    description: "Base unificada",
    icon: Users,
    match: (path) => path.startsWith("/flowastro/campanhas/contatos"),
  },
  {
    href: "/flowastro/campanhas/analytics",
    label: "Analytics",
    description: "Métricas de envio",
    icon: BarChart3,
    match: (path) => path.startsWith("/flowastro/campanhas/analytics"),
  },
];

// "Campanhas" (disparos) fica no topo e cobre a home + o detalhe /campanhas/<id>,
// desde que não seja uma das seções específicas acima.
/** A lista de campanhas só aparece depois de clicar em "Campanhas" (a home fica com o número e o convite). */
export const CAMPAIGNS_LIST_PARAM = "lista";
const CAMPAIGNS_LIST_HREF = `/flowastro/campanhas?${CAMPAIGNS_LIST_PARAM}=1`;
export const CAMPANHAS_NO_NUMBER_MESSAGE = "Conecte seu número e crie sua primeira campanha";

export const CAMPAIGNS_ITEM: CampanhasNavItem = {
  href: CAMPAIGNS_LIST_HREF,
  label: "Campanhas",
  description: "Disparos em massa",
  icon: Send,
  match: (path) =>
    path === "/flowastro/campanhas" ||
    (path.startsWith("/flowastro/campanhas/") && !NAV.some((item) => item.match(path))),
};

/** Primeira aba: benefícios, custos e passo a passo (a home das Campanhas sem a lista). */
const HOW_IT_WORKS_ITEM: CampanhasNavItem = {
  href: "/flowastro/campanhas",
  label: "Como funciona?",
  description: "Benefícios e custos",
  icon: CircleHelp,
  match: (path) => path === "/flowastro/campanhas",
};

/** Seções na ordem do menu, com o rótulo que o menu lateral do FlowAstro mostra. */
export const CAMPANHAS_SECTION_ITEMS = [HOW_IT_WORKS_ITEM, CAMPAIGNS_ITEM, ...NAV];

export interface CampanhasNavState {
  pathname: string;
  isListOpen: boolean;
  isCampaignsLocked: boolean;
}

export function isCampanhasItemActive(item: CampanhasNavItem, { pathname, isListOpen }: CampanhasNavState): boolean {
  if (item === CAMPAIGNS_ITEM && pathname === "/flowastro/campanhas") return isListOpen;
  if (item === HOW_IT_WORKS_ITEM) return pathname === "/flowastro/campanhas" && !isListOpen;
  return item.match(pathname);
}

function toDockItem(item: CampanhasNavItem, navState: CampanhasNavState) {
  const Icon = item.icon;
  if (item === CAMPAIGNS_ITEM && navState.isCampaignsLocked) {
    return { label: item.label, icon: <Lock />, onSelect: () => toast.info(CAMPANHAS_NO_NUMBER_MESSAGE) };
  }
  return { label: item.label, href: item.href, icon: <Icon />, isActive: isCampanhasItemActive(item, navState) };
}

/** Lê a URL (?lista=1) e o número conectado; fica num Suspense por causa do useSearchParams. */
export function useCampanhasNavState(): CampanhasNavState {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { data: sendingNumbers, isLoading } = useSendingNumbers();
  return {
    pathname,
    isListOpen: searchParams.get(CAMPAIGNS_LIST_PARAM) === "1",
    isCampaignsLocked: !isLoading && !sendingNumbers?.length,
  };
}

export function CampanhasShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col">
      <Suspense fallback={null}>
        <CampanhasNavigation />
      </Suspense>
      <main className="min-w-0 flex-1">{children}</main>
    </div>
  );
}

function CampanhasNavigation() {
  const navState = useCampanhasNavState();

  // No celular as quatro seções vão para o dock em órbita (a barra rolável saiu).
  useRegisterOrbitDock({
    leftItems: [toDockItem(CAMPAIGNS_ITEM, navState), toDockItem(NAV[0], navState)],
    // Analytics fica só no menu do computador: no celular o 4º lugar é do "Como funciona?".
    rightItems: [toDockItem(NAV[1], navState), toDockItem(HOW_IT_WORKS_ITEM, navState)],
  });

  return null;
}

/** Container padrão do conteúdo de cada tela do app. */
export function CampanhasContent({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "w-full",
        className,
      )}
    >
      {children}
    </div>
  );
}
