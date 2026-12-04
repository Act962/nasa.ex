"use client";

import { useState } from "react";
import { UserRoundPen } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { useUpdatePaymentPermissions } from "../../hooks/use-payment";
import { describePaymentError } from "../../lib/describe-error";
import {
  ACTION_LABELS,
  ENTRY_SCOPE_LABELS,
  ENTRY_SCOPES,
  PAYMENT_ACTIONS,
  PAYMENT_RESOURCES,
  RESOURCE_LABELS,
  ROLE_DEFAULTS,
  ROLE_DESCRIPTIONS,
  buildLauncherOverride,
  resolveEffectivePermissions,
  resolveEntryRules,
  type PaymentAction,
  type PaymentEntryRules,
  type PaymentEntryScope,
  type PaymentPermissionMatrix,
  type PaymentResource,
} from "../../lib/permissions";

// Ajuste do Financeiro de um usuário (spec 0165): áreas × ações, escopo e tipos dos lançamentos, baixa e o perfil
// pronto "Lançador". Usado em Financeiro → Acesso e em Configurações → Permissões.

type Role = "VIEWER" | "EDITOR" | "ADMIN" | "OWNER";

interface PaymentAccessEditorProps {
  userId: string;
  role: Role;
  permissionsOverride: unknown;
  readonly?: boolean;
}

export function PaymentAccessEditor({ userId, role, permissionsOverride, readonly = false }: PaymentAccessEditorProps) {
  const updatePermissions = useUpdatePaymentPermissions();
  const matrix = resolveEffectivePermissions(role, permissionsOverride);
  const entryRules = resolveEntryRules(permissionsOverride);
  const [launcherTypes, setLauncherTypes] = useState(entryRules.entryTypes);

  const save = async (nextMatrix: PaymentPermissionMatrix, nextRules: PaymentEntryRules, successMessage?: string) => {
    try {
      await updatePermissions.mutateAsync({ userId, permissions: { ...nextMatrix, ...nextRules } });
      if (successMessage) toast.success(successMessage);
    } catch (error) {
      toast.error(describePaymentError(error, "Não foi possível atualizar as permissões"));
    }
  };

  const toggleAction = (resource: PaymentResource, action: PaymentAction, value: boolean) =>
    save({ ...matrix, [resource]: { ...matrix[resource], [action]: value } }, entryRules);

  const applyLauncher = () => {
    if (!launcherTypes.receivable && !launcherTypes.payable) {
      toast.error("Escolha receitas, despesas ou as duas.");
      return;
    }
    const launcher = buildLauncherOverride(launcherTypes);
    save(resolveEffectivePermissions(role, launcher), resolveEntryRules(launcher), "Perfil Lançador aplicado");
  };

  const isDisabled = readonly || updatePermissions.isPending;

  return (
    <div className="space-y-4">
      <div className="rounded-[12px] border border-info/30 bg-info/5 p-3">
        <div className="flex items-start gap-2">
          <UserRoundPen className="mt-0.5 size-4 shrink-0 text-info" />
          <div className="min-w-0 flex-1 space-y-2">
            <div>
              <p className="text-xs font-semibold">Perfil pronto: Lançador</p>
              <p className="text-[11px] text-muted-foreground">
                Lança e vê só o que ele mesmo lançou, escolhe a conta pelo nome e não vê saldos, painel, fluxo de caixa nem
                relatórios. Não marca como pago.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              {(["payable", "receivable"] as const).map((entryKind) => (
                <label key={entryKind} className="flex items-center gap-1.5 text-xs">
                  <Checkbox
                    checked={launcherTypes[entryKind]}
                    disabled={isDisabled}
                    onCheckedChange={(value) => setLauncherTypes({ ...launcherTypes, [entryKind]: value === true })}
                  />
                  {entryKind === "payable" ? "Despesas" : "Receitas"}
                </label>
              ))}
              <Button size="sm" variant="outline" className="h-7 rounded-full text-xs" disabled={isDisabled} onClick={applyLauncher}>
                Aplicar perfil Lançador
              </Button>
            </div>
          </div>
        </div>
      </div>

      <div className="space-y-3 rounded-[12px] border border-border/50 p-3">
        <p className="text-xs font-semibold">Lançamentos</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label className="text-[11px] text-muted-foreground">Quais lançamentos ele vê</Label>
            <Select
              value={entryRules.entryScope}
              disabled={isDisabled}
              onValueChange={(value) => save(matrix, { ...entryRules, entryScope: value as PaymentEntryScope })}
            >
              <SelectTrigger className="h-8 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {ENTRY_SCOPES.map((scope) => (
                  <SelectItem key={scope} value={scope} className="text-xs">
                    {ENTRY_SCOPE_LABELS[scope]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label className="text-[11px] text-muted-foreground">O que ele pode lançar</Label>
            <div className="flex h-8 items-center gap-4">
              {(["payable", "receivable"] as const).map((entryKind) => (
                <label key={entryKind} className="flex items-center gap-1.5 text-xs">
                  <Checkbox
                    checked={entryRules.entryTypes[entryKind]}
                    disabled={isDisabled}
                    onCheckedChange={(value) =>
                      save(matrix, { ...entryRules, entryTypes: { ...entryRules.entryTypes, [entryKind]: value === true } })
                    }
                  />
                  {entryKind === "payable" ? "Despesas" : "Receitas"}
                </label>
              ))}
            </div>
          </div>
        </div>
        <label className="flex items-center justify-between gap-3 text-xs">
          <span>
            Pode marcar como pago/recebido
            <span className="block text-[11px] text-muted-foreground">Desligado: lança em aberto e quem tem acesso dá a baixa.</span>
          </span>
          <Switch
            checked={entryRules.canSettle}
            disabled={isDisabled}
            onCheckedChange={(value) => save(matrix, { ...entryRules, canSettle: value })}
          />
        </label>
        {entryRules.entryScope === "OWN" && (
          <p className="text-[11px] text-muted-foreground">
            Com &quot;só os dele&quot;, o Painel, as Contas, a Conciliação, as Cobranças e a aba Contábil ficam fechados para ele,
            mesmo marcados abaixo.
          </p>
        )}
      </div>

      <div className="space-y-2">
        <p className="text-xs text-muted-foreground">{ROLE_DESCRIPTIONS[role]} Marque ou desmarque para ajustar.</p>
        <div className="overflow-hidden rounded-[12px] border border-border/50">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-muted/30 text-muted-foreground">
                <th className="px-3 py-1.5 text-left">Área</th>
                {PAYMENT_ACTIONS.map((action) => (
                  <th key={action} className="w-14 px-2 py-1.5">
                    {ACTION_LABELS[action]}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {PAYMENT_RESOURCES.map((resource) => (
                <tr key={resource} className="border-t border-border/30">
                  <td className="px-3 py-2">{RESOURCE_LABELS[resource]}</td>
                  {PAYMENT_ACTIONS.map((action) => {
                    const isChecked = matrix[resource][action];
                    const isRoleDefault = ROLE_DEFAULTS[role][resource][action] === isChecked;
                    return (
                      <td key={action} className="px-2 py-2 text-center">
                        <Checkbox
                          checked={isChecked}
                          disabled={isDisabled}
                          onCheckedChange={(value) => toggleAction(resource, action, value === true)}
                          className={isRoleDefault ? "" : "ring-1 ring-warning/50"}
                        />
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
