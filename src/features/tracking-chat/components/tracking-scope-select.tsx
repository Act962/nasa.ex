"use client";

import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { ChevronDownIcon, SearchIcon } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { useChatOrganizationFilterActions } from "../hooks/use-chat-organization-filter";
import {
  ALL_ORGANIZATIONS_TRACKING_ID,
  ALL_TRACKINGS_TRACKING_ID,
  isAllOrganizationsSelection,
  isAllTrackingsSelection,
} from "../lib/unified-chat";
import { OrganizationLogo } from "./organization-logo";

// Seletor de funil do chat. Em "Todas as empresas" mostra as empresas com caixinhas para
// escolher quais entram na lista (spec 0160, RF-1c).

interface ChatOrganization {
  id: string;
  name: string;
  logo: string | null;
}

interface TrackingScopeSelectProps {
  value: string;
  onValueChange: (value: string) => void;
  trackings: { id: string; name: string }[];
  organizations: ChatOrganization[];
  excludedOrganizationIds: string[];
  isAllOrganizationsAvailable: boolean;
  isAllTrackingsAvailable: boolean;
  disabled?: boolean;
}

const keepMenuOpen = (event: Event) => event.preventDefault();

/** Acima disso a lista de empresas ganha busca; abaixo, a busca só ocuparia espaço. */
const ORGANIZATION_SEARCH_THRESHOLD = 6;

const normalizeForSearch = (text: string) =>
  text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

export function TrackingScopeSelect({
  value,
  onValueChange,
  trackings,
  organizations,
  excludedOrganizationIds,
  isAllOrganizationsAvailable,
  isAllTrackingsAvailable,
  disabled,
}: TrackingScopeSelectProps) {
  const { toggleOrganization, showAllOrganizations } = useChatOrganizationFilterActions();
  const searchInputRef = useRef<HTMLInputElement>(null);
  const organizationListRef = useRef<HTMLDivElement>(null);
  // O item do menu pega o foco quando o mouse passa por cima; com a busca em uso, o foco fica nela.
  const keepSearchFocus = (event: React.PointerEvent) => {
    if (document.activeElement === searchInputRef.current) event.preventDefault();
  };
  const isAllOrganizationsView = isAllOrganizationsSelection(value);
  const checkedCount = organizations.length - excludedOrganizationIds.length;
  const [organizationSearch, setOrganizationSearch] = useState("");
  const hasOrganizationSearch = organizations.length > ORGANIZATION_SEARCH_THRESHOLD;
  const normalizedSearch = normalizeForSearch(organizationSearch.trim());
  const visibleOrganizations = normalizedSearch
    ? organizations.filter((organization) => normalizeForSearch(organization.name).includes(normalizedSearch))
    : organizations;

  const selectedLabel = isAllOrganizationsView
    ? excludedOrganizationIds.length
      ? `Todas as empresas · ${checkedCount} de ${organizations.length}`
      : "Todas as empresas"
    : isAllTrackingsSelection(value)
      ? "Todos os funis"
      : trackings.find((tracking) => tracking.id === value)?.name;

  const handleOrganizationToggle = (organizationId: string) => {
    const isChecked = !excludedOrganizationIds.includes(organizationId);
    // Sem nenhuma marcada a lista ficaria vazia sem motivo aparente.
    if (isChecked && checkedCount <= 1) {
      toast.info("Deixe pelo menos uma empresa marcada.");
      return;
    }
    toggleOrganization(organizationId);
  };

  return (
    <DropdownMenu onOpenChange={(isOpen) => !isOpen && setOrganizationSearch("")}>
      <DropdownMenuTrigger
        disabled={disabled}
        className="flex h-10 w-full min-w-0 items-center justify-between gap-2 rounded-lg border border-input bg-background px-3 text-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-input/30"
      >
        <span className={cn("truncate", !selectedLabel && "text-muted-foreground")}>
          {selectedLabel ?? "Selecionar tracking"}
        </span>
        <ChevronDownIcon className="size-4 shrink-0 opacity-50" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="max-h-[70vh] w-(--radix-dropdown-menu-trigger-width) overflow-y-auto">
        <DropdownMenuRadioGroup value={value} onValueChange={onValueChange}>
          {isAllOrganizationsAvailable && (
            // Fica aberto para as caixinhas das empresas aparecerem logo abaixo.
            <DropdownMenuRadioItem value={ALL_ORGANIZATIONS_TRACKING_ID} onSelect={keepMenuOpen}>
              Todas as empresas
            </DropdownMenuRadioItem>
          )}
          {isAllOrganizationsView && (
            <div className="ml-3">
              {(hasOrganizationSearch || excludedOrganizationIds.length > 0) && (
                <div className="flex items-center gap-1 py-1 pl-2">
                  {hasOrganizationSearch && (
                    <div className="relative min-w-0 flex-1">
                      <SearchIcon className="pointer-events-none absolute left-2 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
                      <input
                        value={organizationSearch}
                        onChange={(event) => setOrganizationSearch(event.target.value)}
                        // O menu usa as teclas para navegar e "digitar para achar": aqui elas são do campo.
                        ref={searchInputRef}
                        onKeyDown={(event) => {
                          // Seta para baixo desce para a lista; letras ficam no campo (sem "digitar para achar" do menu).
                          if (event.key === "ArrowDown") {
                            event.preventDefault();
                            organizationListRef.current?.querySelector<HTMLElement>('[role="menuitemcheckbox"]')?.focus();
                            return;
                          }
                          if (event.key.length === 1) event.stopPropagation();
                        }}
                        placeholder="Buscar empresa"
                        aria-label="Buscar empresa"
                        className="h-8 w-full rounded-md border border-input bg-transparent pl-7 pr-2 text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
                      />
                    </div>
                  )}
                  {excludedOrganizationIds.length > 0 && (
                    <DropdownMenuItem
                      className={cn("shrink-0 text-xs text-muted-foreground", !hasOrganizationSearch && "pl-6")}
                      onSelect={(event) => {
                        keepMenuOpen(event);
                        showAllOrganizations();
                      }}
                    >
                      Marcar todas
                    </DropdownMenuItem>
                  )}
                </div>
              )}
              {/* Rola sozinha: com muitas empresas, "Todos os funis" e os funis continuam à vista. */}
              <div ref={organizationListRef} className="max-h-56 overflow-y-auto">
                {visibleOrganizations.map((organization) => (
                  <DropdownMenuCheckboxItem
                    key={organization.id}
                    checked={!excludedOrganizationIds.includes(organization.id)}
                    onCheckedChange={() => handleOrganizationToggle(organization.id)}
                    onSelect={keepMenuOpen}
                    onPointerMove={keepSearchFocus}
                    onPointerLeave={keepSearchFocus}
                  >
                    <OrganizationLogo organization={organization} className="size-5 text-[9px]" />
                    <span className="truncate">{organization.name}</span>
                  </DropdownMenuCheckboxItem>
                ))}
                {visibleOrganizations.length === 0 && (
                  <p className="px-2 py-1.5 text-xs text-muted-foreground">Nenhuma empresa com esse nome.</p>
                )}
              </div>
            </div>
          )}
          {isAllTrackingsAvailable && (
            <DropdownMenuRadioItem value={ALL_TRACKINGS_TRACKING_ID}>Todos os funis</DropdownMenuRadioItem>
          )}
          {(isAllOrganizationsAvailable || isAllTrackingsAvailable) && <DropdownMenuSeparator />}
          {trackings.map((tracking) => (
            <DropdownMenuRadioItem key={tracking.id} value={tracking.id}>
              <span className="truncate">{tracking.name}</span>
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
