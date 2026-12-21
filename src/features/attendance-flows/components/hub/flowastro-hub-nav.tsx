"use client";

import { Suspense, useState, type ComponentType, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import {
  ActivityIcon,
  AlarmClockIcon,
  BotIcon,
  ChevronDownIcon,
  LockIcon,
  SendIcon,
  SettingsIcon,
} from "lucide-react";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { cn } from "@/lib/utils";
import { useCheckPermission } from "@/hooks/use-check-permission";
import { GUIDE_ANCHORS } from "@/features/astro-guides/lib/anchors";
import {
  CAMPAIGNS_ITEM,
  CAMPANHAS_NO_NUMBER_MESSAGE,
  CAMPANHAS_SECTION_ITEMS,
  isCampanhasItemActive,
  useCampanhasNavState,
} from "@/features/campanhas/components/campanhas-shell";
import { useCampanhasSectionCounts } from "@/features/campanhas/hooks/use-campanhas-section-counts";
import { useAttendanceHubOverview } from "../../hooks/use-attendance-hub";

// Menu lateral da central do atendimento (spec 0186, RF-1): grupos que abrem e fecham, um item por tela.

export const ATTENDANCE_SECTIONS = [
  { value: "ia", label: "IA do atendimento" },
  { value: "interacoes", label: "Cliente sem resposta" },
  { value: "consultores", label: "Consultores" },
] as const;

export type AttendanceSection = (typeof ATTENDANCE_SECTIONS)[number]["value"];

const CAMPAIGN_MENU_LABELS: Record<string, string> = {
  [CAMPAIGNS_ITEM.href]: "Disparos",
  "/flowastro/campanhas/templates": "Modelos do WhatsApp",
  "/flowastro/campanhas/email-templates": "Modelos de e-mail",
};

/** Grupo Lembretes (specs 0187 e 0188): cobranças só para quem vê o Financeiro. */
const REMINDER_LINKS: { href: string; label: string; appView?: string }[] = [
  { href: "/flowastro/lembretes/meus", label: "Meus lembretes" },
  { href: "/flowastro/lembretes", label: "Agenda de envios" },
  { href: "/flowastro/lembretes/retornos", label: "Retornos do lead" },
  { href: "/flowastro/lembretes/agenda", label: "Mensagens da agenda" },
  { href: "/flowastro/lembretes/cobrancas", label: "Cobranças", appView: "payment" },
  { href: "/flowastro/lembretes/avisos", label: "Avisos da equipe" },
];

const ITEM_CLASS = "flex h-8 w-full items-center gap-2 rounded-md px-2 text-sm transition-colors";

function itemStateClass(isActive: boolean) {
  return isActive
    ? "bg-muted font-medium text-foreground"
    : "text-muted-foreground hover:bg-muted/60 hover:text-foreground";
}

function NavBadge({ value, tone = "neutral" }: { value?: number; tone?: "neutral" | "warning" }) {
  if (!value) return null;
  return (
    <span
      className={cn(
        "ml-auto min-w-5 rounded-full px-1.5 py-0.5 text-center text-[11px] font-semibold tabular-nums",
        tone === "warning" ? "bg-destructive/15 text-destructive" : "bg-muted text-foreground",
      )}
    >
      {value.toLocaleString("pt-BR")}
    </span>
  );
}

function NavLink({
  href,
  label,
  isActive,
  badge,
  isSubItem = true,
  icon: Icon,
}: {
  href: string;
  label: string;
  isActive: boolean;
  badge?: ReactNode;
  isSubItem?: boolean;
  icon?: ComponentType<{ className?: string }>;
}) {
  return (
    <Link
      href={href}
      aria-current={isActive ? "page" : undefined}
      className={cn(ITEM_CLASS, isSubItem && "pl-8", itemStateClass(isActive))}
    >
      {Icon && <Icon className="size-4 shrink-0" />}
      <span className="truncate">{label}</span>
      {badge}
    </Link>
  );
}

/** O nome do grupo abre a primeira tela dele; a seta só abre e fecha a lista. */
function NavGroup({
  label,
  href,
  icon: Icon,
  children,
}: {
  label: string;
  href: string;
  icon: ComponentType<{ className?: string }>;
  children: ReactNode;
}) {
  const [isOpen, setIsOpen] = useState(true);
  return (
    <Collapsible open={isOpen} onOpenChange={setIsOpen} className="mt-1">
      <div className="flex items-center rounded-md hover:bg-muted/60">
        <Link
          href={href}
          onClick={() => setIsOpen(true)}
          className={cn(ITEM_CLASS, "min-w-0 flex-1 font-medium text-foreground")}
        >
          <Icon className="size-4 shrink-0 text-muted-foreground" />
          <span className="truncate">{label}</span>
        </Link>
        <CollapsibleTrigger
          aria-label={isOpen ? `Recolher ${label}` : `Abrir ${label}`}
          className="flex size-8 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:text-foreground"
        >
          <ChevronDownIcon className={cn("size-4 transition-transform", !isOpen && "-rotate-90")} />
        </CollapsibleTrigger>
      </div>
      <CollapsibleContent className="mt-0.5 space-y-0.5">{children}</CollapsibleContent>
    </Collapsible>
  );
}

function useAttendanceLinks() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const isAttendancePage = pathname.startsWith("/flowastro/atendimento");
  const currentSection = searchParams.get("secao") ?? "ia";
  const selectedNumber = searchParams.get("numero");
  return ATTENDANCE_SECTIONS.map((section) => {
    const params = new URLSearchParams({ secao: section.value });
    if (selectedNumber) params.set("numero", selectedNumber);
    return {
      label: section.label,
      href: `/flowastro/atendimento?${params.toString()}`,
      isActive: isAttendancePage && currentSection === section.value,
    };
  });
}

function CampaignsGroup() {
  const navState = useCampanhasNavState();
  const counts = useCampanhasSectionCounts();
  return (
    <NavGroup label="Campanhas" href={CAMPANHAS_SECTION_ITEMS[0].href} icon={SendIcon}>
      {CAMPANHAS_SECTION_ITEMS.map((item) => {
        const label = CAMPAIGN_MENU_LABELS[item.href] ?? item.label;
        if (item === CAMPAIGNS_ITEM && navState.isCampaignsLocked) {
          return (
            <button
              key={item.href}
              type="button"
              aria-disabled
              title={CAMPANHAS_NO_NUMBER_MESSAGE}
              onClick={() => toast.info(CAMPANHAS_NO_NUMBER_MESSAGE)}
              className={cn(ITEM_CLASS, "cursor-not-allowed pl-8 text-muted-foreground opacity-60")}
            >
              <span className="truncate">{label}</span>
              <LockIcon className="ml-auto size-3.5" />
            </button>
          );
        }
        return (
          <NavLink
            key={item.href}
            href={item.href}
            label={label}
            isActive={isCampanhasItemActive(item, navState)}
            badge={<NavBadge value={counts[item.href]} />}
          />
        );
      })}
    </NavGroup>
  );
}

function HubNavContent() {
  const pathname = usePathname();
  const { isAppHidden } = useCheckPermission();
  const canSeeHub = !isAppHidden("flowastro");
  const { data } = useAttendanceHubOverview({ enabled: canSeeHub });
  const attendanceLinks = useAttendanceLinks();
  const canSeeCampaigns = !isAppHidden("campanhas");
  const disconnectedCount = data ? data.stats.numberCount - data.stats.connectedNumberCount : 0;

  return (
    <nav data-guide={GUIDE_ANCHORS.flowastroHubTabs.id} className="space-y-0.5">
      {canSeeHub && (
        <NavLink
          href="/flowastro"
          label="Resumo"
          icon={ActivityIcon}
          isSubItem={false}
          isActive={pathname === "/flowastro"}
          badge={<NavBadge value={data?.attention.length} tone="warning" />}
        />
      )}
      {canSeeHub && (
        <NavGroup label="Atendimento" href="/flowastro/fluxos" icon={BotIcon}>
          <NavLink
            href="/flowastro/fluxos"
            label="Fluxos"
            isActive={pathname.startsWith("/flowastro/fluxos")}
            badge={<NavBadge value={data?.stats.flowCount} />}
          />
          {attendanceLinks.map((link) => (
            <NavLink key={link.href} href={link.href} label={link.label} isActive={link.isActive} />
          ))}
        </NavGroup>
      )}
      {canSeeCampaigns && <CampaignsGroup />}
      {canSeeHub && (
        <NavGroup label="Lembretes" href="/flowastro/lembretes/meus" icon={AlarmClockIcon}>
          {REMINDER_LINKS.filter((link) => !link.appView || !isAppHidden(link.appView)).map((link) => (
            <NavLink key={link.href} href={link.href} label={link.label} isActive={pathname === link.href} />
          ))}
        </NavGroup>
      )}
      {canSeeHub && (
        <NavGroup label="Configurações" href="/flowastro/numeros" icon={SettingsIcon}>
          <NavLink
            href="/flowastro/numeros"
            label="Números"
            isActive={pathname.startsWith("/flowastro/numeros")}
            badge={<NavBadge value={disconnectedCount} tone="warning" />}
          />
        </NavGroup>
      )}
    </nav>
  );
}

/** Menu do computador: coluna fixa à esquerda do conteúdo. */
export function FlowAstroHubNav() {
  return (
    <aside className="sticky top-14 hidden h-[calc(100svh-3.5rem)] w-60 shrink-0 overflow-y-auto border-r bg-background p-3 md:block">
      <Suspense fallback={null}>
        <HubNavContent />
      </Suspense>
    </aside>
  );
}

const MOBILE_LINKS = [
  { href: "/flowastro", label: "Resumo", appView: "flowastro", match: (path: string) => path === "/flowastro" },
  { href: "/flowastro/fluxos", label: "Fluxos", appView: "flowastro", match: (path: string) => path.startsWith("/flowastro/fluxos") },
  { href: "/flowastro/atendimento", label: "Atendimento", appView: "flowastro", match: (path: string) => path.startsWith("/flowastro/atendimento") },
  { href: "/flowastro/campanhas", label: "Campanhas", appView: "campanhas", match: (path: string) => path.startsWith("/flowastro/campanhas") },
  { href: "/flowastro/lembretes", label: "Lembretes", appView: "flowastro", match: (path: string) => path.startsWith("/flowastro/lembretes") },
  { href: "/flowastro/numeros", label: "Números", appView: "flowastro", match: (path: string) => path.startsWith("/flowastro/numeros") },
];

/** No celular não cabe a coluna: uma linha rolável com as áreas principais. */
export function FlowAstroHubMobileNav() {
  const pathname = usePathname();
  const { isAppHidden } = useCheckPermission();
  return (
    <nav className="-mx-4 mb-5 flex gap-1.5 overflow-x-auto px-4 pb-1 md:hidden">
      {MOBILE_LINKS.filter((link) => !isAppHidden(link.appView)).map((link) => (
        <Link
          key={link.href}
          href={link.href}
          className={cn(
            "shrink-0 rounded-full border px-3 py-1.5 text-xs font-medium",
            link.match(pathname) ? "bg-foreground text-background" : "bg-card text-muted-foreground",
          )}
        >
          {link.label}
        </Link>
      ))}
    </nav>
  );
}
