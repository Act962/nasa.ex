"use client";

import { useMemo, useState } from "react";
import { Bot, ChevronDown, RotateCcw, Search } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { useSetMemberPermissions } from "@/features/permissions/hooks/use-member-permissions";
import { MemberFinanceAccess } from "@/features/payment/components/access/member-finance-access";
import {
  ALL_APPS,
  EXTENDED_ACTIONS_BY_APP,
  MCP_READ_ONLY_KEY,
  RESOURCES_BY_APP,
  ROLE_LABELS,
  type AppPermissions,
  type PermissionAction,
} from "@/features/permissions/lib/app-permission-catalog";

const BASE_ACTIONS: { action: PermissionAction; label: string }[] = [
  { action: "canView", label: "Ver" },
  { action: "canCreate", label: "Criar" },
  { action: "canEdit", label: "Editar" },
  { action: "canDelete", label: "Excluir" },
];

const EXTENDED_LABELS: Partial<Record<PermissionAction, string>> = { canApprove: "Aprovar", canPay: "Pagar" };
const ACTION_LABELS: Record<PermissionAction, string> = { canView: "Ver", canCreate: "Criar", canEdit: "Editar", canDelete: "Excluir", canApprove: "Aprovar", canPay: "Pagar" };
const NO_ACCESS: AppPermissions = { canView: false, canCreate: false, canEdit: false, canDelete: false, canApprove: false, canPay: false };

function normalize(text: string): string {
  return text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

interface MemberPermissionsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  member: { userId: string; name: string; role: string };
  /** Permissões do papel da pessoa, por app (matriz já resolvida). */
  rolePermissions: Record<string, AppPermissions>;
  /** Exceções já salvas da pessoa, por app. */
  savedOverrides: Record<string, AppPermissions>;
}

/** Permissões de UMA pessoa (spec 0152): cada app segue o papel ou tem exceção própria. */
export function MemberPermissionsDialog({ open, onOpenChange, member, rolePermissions, savedOverrides }: MemberPermissionsDialogProps) {
  const [overrides, setOverrides] = useState<Record<string, AppPermissions>>(savedOverrides);
  const setMemberPermissions = useSetMemberPermissions();

  // Campos do Financeiro por pessoa (spec 0165): abre o mesmo acesso de Financeiro → Acesso.
  const [isFinanceDetailOpen, setIsFinanceDetailOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [expandedApps, setExpandedApps] = useState<Set<string>>(new Set());
  const effectiveFor = (appKey: string): AppPermissions => overrides[appKey] ?? rolePermissions[appKey] ?? NO_ACCESS;
  // Recurso herda (spec 0201, RF-10): pessoa no recurso → pessoa no app → papel no recurso (já herda do app).
  const resourceEffectiveFor = (appKey: string, resourceKey: string): AppPermissions => {
    if (overrides[appKey] && !overrides[appKey].canView) return NO_ACCESS;
    return overrides[resourceKey] ?? overrides[appKey] ?? rolePermissions[resourceKey] ?? effectiveFor(appKey);
  };
  const keysOfApp = (appKey: string) => [appKey, ...(RESOURCES_BY_APP[appKey] ?? []).map((resource) => resource.key)];

  const toggleResource = (appKey: string, resourceKey: string, action: PermissionAction, isEnabled: boolean) =>
    setOverrides({ ...overrides, [resourceKey]: { ...resourceEffectiveFor(appKey, resourceKey), [action]: isEnabled } });

  const removeKeys = (keys: string[]) => {
    const next = { ...overrides };
    for (const key of keys) delete next[key];
    setOverrides(next);
  };

  /** Atalhos por app (RF-13): aplicam no app e limpam os recursos, que voltam a herdar dele. */
  const applyPreset = (appKey: string, preset: "view" | "default" | "all") => {
    const next = { ...overrides };
    for (const key of keysOfApp(appKey)) delete next[key];
    const extended = EXTENDED_ACTIONS_BY_APP[appKey] ?? [];
    if (preset === "view") next[appKey] = { ...NO_ACCESS, canView: true };
    if (preset === "all") next[appKey] = { canView: true, canCreate: true, canEdit: true, canDelete: true, canApprove: extended.includes("canApprove"), canPay: extended.includes("canPay") };
    setOverrides(next);
  };

  const toggleExpanded = (appKey: string) => {
    const next = new Set(expandedApps);
    if (next.has(appKey)) next.delete(appKey);
    else next.add(appKey);
    setExpandedApps(next);
  };

  const normalizedSearch = normalize(searchTerm.trim());
  const visibleApps = useMemo(
    () =>
      ALL_APPS.flatMap((app) => {
        const allResources = RESOURCES_BY_APP[app.key] ?? [];
        if (!normalizedSearch) return [{ app, resources: allResources, isAppMatch: true }];
        const isAppMatch = normalize(app.label).includes(normalizedSearch);
        const resources = allResources.filter((resource) => isAppMatch || normalize(`${resource.label} ${resource.description}`).includes(normalizedSearch));
        return isAppMatch || resources.length > 0 ? [{ app, resources, isAppMatch }] : [];
      }),
    [normalizedSearch],
  );

  /** App com recursos: só o "Ver" muda. Cada recurso guarda o que vale hoje, para voltar igual quando o app voltar. */
  const toggleAppView = (appKey: string, isEnabled: boolean) => {
    const resourceKeys = (RESOURCES_BY_APP[appKey] ?? []).map((resource) => resource.key);
    const next = { ...overrides };
    if (!isEnabled) {
      for (const resourceKey of resourceKeys) next[resourceKey] = resourceEffectiveFor(appKey, resourceKey);
      next[appKey] = { ...effectiveFor(appKey), canView: false };
    } else {
      // App desligado antes de os recursos guardarem o que valiam: volta a seguir o papel.
      const hasSavedResources = resourceKeys.some((resourceKey) => overrides[resourceKey]);
      const base = hasSavedResources ? effectiveFor(appKey) : (rolePermissions[appKey] ?? NO_ACCESS);
      if (!hasSavedResources && base.canView) delete next[appKey];
      else next[appKey] = { ...base, canView: true };
    }
    setOverrides(next);
  };

  const toggle = (appKey: string, action: PermissionAction, isEnabled: boolean) => {
    if (action === "canView" && RESOURCES_BY_APP[appKey]) return toggleAppView(appKey, isEnabled);
    const next = { ...effectiveFor(appKey), [action]: isEnabled };
    // Sem "Ver" o resto não faz sentido; ligar qualquer ação liga o "Ver".
    if (action === "canView" && !isEnabled) Object.assign(next, { canCreate: false, canEdit: false, canDelete: false, canApprove: false, canPay: false });
    if (action !== "canView" && isEnabled) next.canView = true;
    setOverrides({ ...overrides, [appKey]: next });
  };

  // "Pelo MCP: só consultar" (spec 0201, RF-6): linha própria, fora da lista de apps.
  const isMcpReadOnly = Boolean(overrides[MCP_READ_ONLY_KEY]);
  const setMcpReadOnly = (isEnabled: boolean) => {
    if (!isEnabled) return removeKeys([MCP_READ_ONLY_KEY]);
    setOverrides({
      ...overrides,
      [MCP_READ_ONLY_KEY]: { canView: true, canCreate: false, canEdit: false, canDelete: false, canApprove: false, canPay: false },
    });
  };

  const save = () => {
    setMemberPermissions.mutate(
      { userId: member.userId, overrides: Object.entries(overrides).map(([appKey, permissions]) => ({ appKey, ...permissions })) },
      {
        onSuccess: () => {
          toast.success(`Permissões de ${member.name} salvas.`);
          onOpenChange(false);
        },
        onError: (error) => toast.error(error.message || "Não foi possível salvar."),
      },
    );
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[92dvh] flex-col gap-3 sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Permissões de {member.name}</DialogTitle>
          <DialogDescription>
            Cada app e recurso segue o papel {ROLE_LABELS[member.role] ?? member.role} até você mudar algo. Sem &quot;Ver&quot;, o app some do menu dessa pessoa.
          </DialogDescription>
        </DialogHeader>

        <label className="flex items-start gap-3 rounded-xl border bg-muted/30 px-3 py-3">
          <Bot className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-medium">Pelo MCP: só consultar</span>
            <span className="block text-xs text-muted-foreground">
              Ligado, o Claude, o ChatGPT e outras IAs conectadas só leem dados em nome desta pessoa. Para criar, mudar ou excluir, ela usa a tela.
            </span>
          </span>
          <Switch checked={isMcpReadOnly} onCheckedChange={setMcpReadOnly} aria-label="Pelo MCP: só consultar" />
        </label>

        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={searchTerm}
            onChange={(event) => setSearchTerm(event.target.value)}
            placeholder="Buscar app ou recurso (ex.: tag, coluna, exportar)"
            className="h-9 pl-8 text-sm"
          />
        </div>

        <ul className="min-h-0 flex-1 divide-y overflow-y-auto rounded-xl border">
          {visibleApps.length === 0 && <li className="px-3 py-8 text-center text-sm text-muted-foreground">Nada encontrado para “{searchTerm}”.</li>}
          {visibleApps.map(({ app, resources, isAppMatch }) => {
            const permissions = effectiveFor(app.key);
            const isCustom = keysOfApp(app.key).some((key) => Boolean(overrides[key]));
            const isExpanded = expandedApps.has(app.key) || (Boolean(normalizedSearch) && !isAppMatch);
            // App com recursos: as ações ficam nos recursos; no app sobra só o "Ver" (se aparece no menu).
            const hasResources = (RESOURCES_BY_APP[app.key] ?? []).length > 0;
            const actions = hasResources
              ? BASE_ACTIONS.filter(({ action }) => action === "canView")
              : [
                  ...BASE_ACTIONS,
                  ...(EXTENDED_ACTIONS_BY_APP[app.key] ?? []).map((action) => ({ action, label: EXTENDED_LABELS[action] ?? action })),
                ];
            return (
              <li key={app.key} className={cn("space-y-2 px-3 py-3", !permissions?.canView && "opacity-70")}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="flex min-w-0 items-center gap-2 text-sm font-medium">
                    <span aria-hidden>{app.icon}</span>
                    <span className="truncate">{app.label}</span>
                    {isCustom ? (
                      <span className="rounded-full bg-warning/15 px-2 py-0.5 text-[10px] font-semibold text-warning">Personalizado</span>
                    ) : (
                      <span className="text-[11px] font-normal text-muted-foreground">Padrão do papel</span>
                    )}
                  </span>
                  <span className="flex shrink-0 items-center gap-1">
                    <Button type="button" size="sm" variant="outline" className="h-6 rounded-full px-2 text-[11px]" onClick={() => applyPreset(app.key, "view")}>
                      Só ver
                    </Button>
                    <Button type="button" size="sm" variant="outline" className="h-6 gap-1 rounded-full px-2 text-[11px]" onClick={() => applyPreset(app.key, "default")} disabled={!isCustom}>
                      <RotateCcw className="size-3" /> Padrão
                    </Button>
                    <Button type="button" size="sm" variant="outline" className="h-6 rounded-full px-2 text-[11px]" onClick={() => applyPreset(app.key, "all")}>
                      Tudo
                    </Button>
                  </span>
                </div>
                <div className="flex flex-wrap gap-x-4 gap-y-2">
                  {actions.map(({ action, label }) => (
                    <label key={action} className="flex items-center gap-1.5 text-xs">
                      <Switch
                        checked={Boolean(permissions?.[action])}
                        onCheckedChange={(isEnabled) => toggle(app.key, action, isEnabled)}
                        aria-label={`${label} em ${app.label}`}
                      />
                      {label}
                    </label>
                  ))}
                  {hasResources && <span className="self-center text-[11px] text-muted-foreground">Criar, editar e excluir: nos recursos abaixo.</span>}
                </div>
                {resources.length > 0 && (
                  <div className="rounded-lg border bg-muted/20">
                    <button type="button" className="flex w-full items-center justify-between px-3 py-2 text-left text-xs font-medium" onClick={() => toggleExpanded(app.key)} aria-expanded={isExpanded}>
                      Recursos de {app.label} ({resources.length})
                      <ChevronDown className={cn("size-3.5 transition-transform", isExpanded && "rotate-180")} />
                    </button>
                    {isExpanded && (
                      <ul className="divide-y border-t">
                        {resources.map((resource) => {
                          const resourcePermissions = resourceEffectiveFor(app.key, resource.key);
                          return (
                            <li key={resource.key} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                              <span className="min-w-0">
                                <span className="flex items-center gap-1.5 text-xs font-medium">
                                  {resource.label}
                                  {overrides[resource.key] && <span className="size-1.5 rounded-full bg-warning" aria-label="Personalizado" />}
                                </span>
                                <span className="block text-[11px] text-muted-foreground">{resource.description}</span>
                              </span>
                              <span className="flex flex-wrap gap-x-3 gap-y-1">
                                {resource.actions.map((action) => (
                                  <label key={action} className="flex items-center gap-1.5 text-xs">
                                    <Switch
                                      checked={resourcePermissions[action]}
                                      disabled={!permissions.canView}
                                      onCheckedChange={(isEnabled) => toggleResource(app.key, resource.key, action, isEnabled)}
                                      aria-label={`${ACTION_LABELS[action]} ${resource.label}`}
                                    />
                                    {ACTION_LABELS[action]}
                                  </label>
                                ))}
                              </span>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </div>
                )}
                {app.key === "financeiro" && (
                  <div className="space-y-2 pt-1">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-7 gap-1 rounded-full text-xs"
                      onClick={() => setIsFinanceDetailOpen((isOpen) => !isOpen)}
                    >
                      Personalizar Financeiro
                      <ChevronDown className={cn("size-3 transition-transform", isFinanceDetailOpen && "rotate-180")} />
                    </Button>
                    {isFinanceDetailOpen && <MemberFinanceAccess userId={member.userId} name={member.name} />}
                  </div>
                )}
              </li>
            );
          })}
        </ul>

        <div className="flex justify-end gap-2 border-t pt-3">
          <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button type="button" onClick={save} disabled={setMemberPermissions.isPending}>
            {setMemberPermissions.isPending ? "Salvando..." : "Salvar permissões"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
