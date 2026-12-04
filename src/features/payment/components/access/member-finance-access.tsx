"use client";

import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { useGrantPaymentAccess, useMyPaymentAccess, usePaymentAccessList, useUpdatePaymentPermissions } from "../../hooks/use-payment";
import { describePaymentError } from "../../lib/describe-error";
import { buildLauncherOverride } from "../../lib/permissions";
import { PaymentAccessEditor } from "./payment-access-editor";

// "Personalizar Financeiro" de uma pessoa em Configurações → Permissões (spec 0165, RF-6). Edita o mesmo acesso do
// Financeiro (Financeiro → Acesso), sem cópia. Só o Proprietário do Financeiro altera.

type Role = "VIEWER" | "EDITOR" | "ADMIN" | "OWNER";

export function MemberFinanceAccess({ userId, name }: { userId: string; name: string }) {
  const myAccess = useMyPaymentAccess();
  const isFinanceOwner = myAccess.data?.authorized === true && myAccess.data.role === "OWNER";
  const accessList = usePaymentAccessList();
  const grantAccess = useGrantPaymentAccess();
  const updatePermissions = useUpdatePaymentPermissions();

  if (myAccess.isLoading || accessList.isLoading) {
    return (
      <div className="grid h-16 place-items-center">
        <Spinner className="size-4" />
      </div>
    );
  }
  if (!isFinanceOwner || accessList.isError) {
    return <p className="text-xs text-muted-foreground">Só o Proprietário do Financeiro ajusta o acesso das pessoas ao Financeiro.</p>;
  }

  const record = accessList.data?.records.find((accessRecord) => accessRecord.userId === userId);

  const grantAsLauncher = async () => {
    try {
      await grantAccess.mutateAsync({ userId, role: "EDITOR", sendVia: "email" });
      await updatePermissions.mutateAsync({ userId, permissions: buildLauncherOverride({ receivable: false, payable: true }) });
      toast.success(`${name} agora lança despesas no Financeiro. Ajuste abaixo se precisar.`);
    } catch (error) {
      toast.error(describePaymentError(error, "Não foi possível liberar o acesso"));
    }
  };

  if (!record || !record.isAuthorized) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-[12px] border border-dashed p-3">
        <p className="text-xs text-muted-foreground">{name} não tem acesso ao Financeiro.</p>
        <Button size="sm" className="h-7 rounded-full text-xs" disabled={grantAccess.isPending || updatePermissions.isPending} onClick={grantAsLauncher}>
          Dar acesso como Lançador
        </Button>
      </div>
    );
  }

  return <PaymentAccessEditor userId={userId} role={record.role as Role} permissionsOverride={record.permissions} />;
}
