"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { orpc } from "@/lib/orpc";
import { authClient } from "@/lib/auth-client";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Shield,
  Users,
  ChevronDown,
  ChevronUp,
  Lock,
  UserPlus,
  Building2,
  Star,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

import { ROLE_META, RoleBadge } from "./role-config";
import { PermissionMatrix } from "./permission-matrix";
import { MemberList } from "./member-list";
import { MemberPermissionsDialog } from "./member-permissions-dialog";
import { AddMemberDialog } from "./add-member-dialog";
import { MetaAccountsTab } from "./meta-accounts-tab";
import { AccessPanel as PaymentAccessPanel } from "@/features/payment/components/access/access-panel";
import { useMyPaymentAccess } from "@/features/payment/hooks/use-payment";
import { Landmark } from "lucide-react";
import { usePermissionsMutations } from "./hooks/use-permissions-mutations";

export function PermissionsTab() {
  const { data: session } = authClient.useSession();
  const [showMatrix, setShowMatrix] = useState(true);
  const [showMetaAccounts, setShowMetaAccounts] = useState(false);
  const [showPaymentAccess, setShowPaymentAccess] = useState(false);

  // Add member dialog state
  const [addDialogOpen, setAddDialogOpen] = useState(false);
  const [createdPassword, setCreatedPassword] = useState<string | null>(null);
  const [editingMember, setEditingMember] = useState<{ userId: string; name: string; role: string } | null>(null);

  const { data, isLoading } = useQuery({
    ...orpc.permissions.getPermissions.queryOptions(),
  });

  const myPaymentAccess = useMyPaymentAccess();

  const { updatePerm, updateRole, removeMember, addMember } =
    usePermissionsMutations();

  if (isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-48 w-full" />
      </div>
    );
  }

  const currentMember = data?.members.find(
    (m) => m.userId === session?.user.id,
  );
  const isMaster = currentMember?.role === "owner";
  const isModerador = currentMember?.role === "moderador";
  const canManage = isMaster || isModerador;
  // Master e Moderador gerenciam permissões (spec 0201, RF-1).
  const canManagePermissions = canManage;

  // Acesso financeiro: visível pra OWNER/ADMIN do Payment. Exceção bootstrap:
  // se a org ainda não tem NINGUÉM autorizado E o caller é master da org,
  // libera a aba pra ele criar o primeiro OWNER. Assim que existir OWNER de
  // verdade, o master perde a visibilidade (se não for ele mesmo o OWNER).
  const paymentRole = myPaymentAccess.data?.authorized
    ? myPaymentAccess.data.role
    : null;
  const orgHasAnyAccess = myPaymentAccess.data?.orgHasAnyAccess ?? true;
  const isBootstrapPhase = isMaster && !orgHasAnyAccess;
  const canSeePaymentAccess =
    paymentRole === "OWNER" || paymentRole === "ADMIN" || isBootstrapPhase;
  const canEditPaymentAccess = paymentRole === "OWNER" || isBootstrapPhase;

  const handlePermUpdate = (
    role: string,
    appKey: string,
    field: string,
    val: boolean,
  ) => {
    const cur = data?.matrix?.[role]?.[appKey];
    if (!cur) return;
    updatePerm.mutate({
      role,
      appKey,
      canView: field === "canView" ? val : cur.canView,
      canCreate: field === "canCreate" ? val : cur.canCreate,
      canEdit: field === "canEdit" ? val : cur.canEdit,
      canDelete: field === "canDelete" ? val : cur.canDelete,
      // Reenvia as ações especiais atuais: sem isso, mexer no CRUD zerava
      // "aprovar/pagar" (o servidor grava false quando o campo não vem).
      canApprove: field === "canApprove" ? val : cur.canApprove,
      canPay: field === "canPay" ? val : cur.canPay,
    });
  };

  const handleAddMember = (formData: {
    email: string;
    name: string;
    role: "owner" | "admin" | "member" | "moderador";
  }) => {
    addMember.mutate(formData, {
      onSuccess: (data) => {
        if (data.isNewUser && data.tempPassword) {
          setCreatedPassword(data.tempPassword);
        } else {
          toast.success("Usuário adicionado à organização!");
          setAddDialogOpen(false);
        }
      },
    });
  };

  return (
    <div className="space-y-8">
      {/* ── Page header ───────────────────────────────────────────────────── */}
      <div className="flex items-start justify-between gap-4">
        <div className="max-md:hidden">
          <h2 className="text-2xl font-bold">Gerenciamento de Permissões</h2>
          <p className="text-sm text-muted-foreground mt-1">
            Controle o acesso de cada tipo de usuário aos apps e ferramentas da
            empresa
          </p>
        </div>
        {currentMember && (
          <div className="flex shrink-0 items-center gap-2 md:block md:text-right">
            <p className="text-xs text-muted-foreground md:mb-1">Seu cargo</p>
            <RoleBadge role={currentMember.role} />
          </div>
        )}
      </div>

      {/* ── Role legend ───────────────────────────────────────────────────── */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {Object.entries(ROLE_META).map(([role, meta]) => (
          <div
            key={role}
            className={cn(
              "rounded-xl border p-3 space-y-1",
              meta.bg,
              meta.border,
            )}
          >
            <span className={cn("text-xs font-bold", meta.color)}>
              {meta.label}
            </span>
            <p className="text-[11px] text-muted-foreground">
              {meta.description}
            </p>
          </div>
        ))}
      </div>

      {/* ── Members table ─────────────────────────────────────────────────── */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-base font-semibold flex items-center gap-2">
            <Users className="size-4" /> Participantes (
            {data?.members.length ?? 0})
          </h3>
          <div className="flex w-full flex-wrap items-center gap-3 sm:w-auto">
            <span className="flex items-center gap-1 text-xs text-muted-foreground">
              <Star className="size-3.5 text-warning" />
              {(data?.starsBalance ?? 0).toLocaleString("pt-BR")} Stars na conta
            </span>
            {canManage && (
              <Button
                size="sm"
                className="h-11 w-full gap-1.5 rounded-full text-xs sm:h-9 sm:w-auto"
                onClick={() => {
                  setCreatedPassword(null);
                  setAddDialogOpen(true);
                }}
              >
                <UserPlus className="size-3.5" />
                Adicionar Usuário
              </Button>
            )}
          </div>
        </div>

        <MemberList
          members={(data?.members as any) ?? []}
          currentUserId={session?.user.id}
          isMaster={isMaster}
          canManage={canManage}
          onUpdateRole={(memberId, role) =>
            updateRole.mutate({
              memberId,
              role: role as any,
            })
          }
          onRemoveMember={(memberId) => removeMember.mutate(memberId)}
          canEditPermissions={canManagePermissions}
          onEditPermissions={(member) => setEditingMember({ userId: member.userId, name: member.user.name, role: member.role })}
        />
        {editingMember && data ? (
          <MemberPermissionsDialog
            key={editingMember.userId}
            open
            onOpenChange={(isOpen) => !isOpen && setEditingMember(null)}
            member={editingMember}
            rolePermissions={data.matrix[editingMember.role] ?? {}}
            savedOverrides={data.memberOverrides?.[editingMember.userId] ?? {}}
          />
        ) : null}
      </div>

      {/* ── Permission Matrix ──────────────────────────────────────────────── */}
      <div className="space-y-3">
        <button
          className="flex min-h-11 w-full items-center gap-2 text-left text-base font-semibold"
          onClick={() => setShowMatrix((v) => !v)}
        >
          <Shield className="size-4" />
          Matriz de Permissões
          {showMatrix ? (
            <ChevronUp className="size-4 ml-auto" />
          ) : (
            <ChevronDown className="size-4 ml-auto" />
          )}
        </button>

        {showMatrix && (
          <div className="rounded-xl border overflow-hidden">
            {!canManagePermissions && (
              <div className="flex items-center gap-2 px-4 py-2.5 bg-warning/15 text-xs text-warning">
                <Lock className="size-3.5" /> Apenas o Master ou um Moderador pode editar as
                permissões
              </div>
            )}
            <div className="p-2">
              <PermissionMatrix
                apps={data?.apps ?? []}
                extendedActionsByApp={data?.extendedActionsByApp ?? {}}
                matrix={data?.matrix ?? {}}
                isMaster={canManagePermissions}
                onUpdate={handlePermUpdate}
              />
            </div>
          </div>
        )}
      </div>

      {/* ── Acesso por conta Meta ─────────────────────────────────────────── */}
      {isMaster && (
        <div className="space-y-3">
          <button
            className="flex min-h-11 w-full items-center gap-2 text-left text-base font-semibold"
            onClick={() => setShowMetaAccounts((v) => !v)}
          >
            <Building2 className="size-4" />
            Acesso por conta Meta
            {showMetaAccounts ? (
              <ChevronUp className="size-4 ml-auto" />
            ) : (
              <ChevronDown className="size-4 ml-auto" />
            )}
          </button>

          {showMetaAccounts && <MetaAccountsTab />}
        </div>
      )}

      {/* ── Acesso Financeiro (ÓRBITA Payment) ──────────────────────────────── */}
      {/* Restrito a OWNER/ADMIN do PaymentAccess — owner da ORG sem registro
          autorizado em PaymentAccess NÃO vê nada aqui (esse é o ponto da
          feature). ADMIN vê em read-only; só OWNER edita. */}
      {canSeePaymentAccess && (
        <div className="space-y-3">
          <button
            className="flex min-h-11 w-full items-center gap-2 text-left text-base font-semibold"
            onClick={() => setShowPaymentAccess((value) => !value)}
          >
            <Landmark className="size-4 text-info" />
            Acesso Financeiro
            {isBootstrapPhase && (
              <span className="text-[10px] font-normal text-warning border border-warning/30 bg-warning/15 rounded-full px-1.5">
                bootstrap — defina o primeiro OWNER
              </span>
            )}
            {!canEditPaymentAccess && !isBootstrapPhase && (
              <span className="text-[10px] font-normal text-muted-foreground border rounded-full px-1.5">
                somente leitura
              </span>
            )}
            {showPaymentAccess ? (
              <ChevronUp className="size-4 ml-auto" />
            ) : (
              <ChevronDown className="size-4 ml-auto" />
            )}
          </button>

          {showPaymentAccess && (
            <div className="rounded-xl border p-4">
              <PaymentAccessPanel readonly={!canEditPaymentAccess} />
            </div>
          )}
        </div>
      )}

      {/* ── Stars usage ──
          O bloco "Consumo de Stars (últimas 200 transações)" foi movido pro
          popup "Histórico de consumo" no widget de Stars do header — clica
          no ícone ⭐ → Histórico. */}

      {/* ── Add User Dialog ───────────────────────────────────────────────── */}
      <AddMemberDialog
        open={addDialogOpen}
        onOpenChange={setAddDialogOpen}
        isAdding={addMember.isPending}
        isMaster={isMaster}
        onAdd={handleAddMember}
        createdPassword={createdPassword}
        resetCreatedPassword={() => setCreatedPassword(null)}
      />
    </div>
  );
}
