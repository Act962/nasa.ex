"use client";

import { Button } from "@/components/ui/button";
import { authClient } from "@/lib/auth-client";
import { useQueryClient } from "@tanstack/react-query";
import { BuildingIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

// Conversa de outra empresa aberta pela visão "Todas as empresas" (spec 0160, D-5): os módulos
// do lead (arquivos, contratos, agenda...) usam a empresa ativa, então abrem depois da troca.
export function OtherOrganizationNotice({
  organizationId,
  organizationName,
  compact = false,
}: {
  organizationId: string;
  organizationName: string;
  compact?: boolean;
}) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [isSwitching, setIsSwitching] = useState(false);

  const switchOrganization = async () => {
    setIsSwitching(true);
    try {
      const { error } = await authClient.organization.setActive({ organizationId });
      if (error) {
        toast.error("Não consegui trocar de empresa. Tente de novo.");
        return;
      }
      router.refresh();
      // Reset, como no seletor de empresa: nada da empresa anterior fica na tela.
      await queryClient.resetQueries();
      toast.success(`Agora você está em ${organizationName}`);
    } finally {
      setIsSwitching(false);
    }
  };

  if (compact) {
    return (
      <Button
        size="icon"
        variant="outline"
        className="rounded-full"
        onClick={switchOrganization}
        disabled={isSwitching}
        title={`Trocar para a empresa ${organizationName}`}
      >
        <BuildingIcon className="size-4" />
      </Button>
    );
  }

  return (
    <div className="flex flex-col gap-2 rounded-xl border bg-muted/40 p-3 text-xs">
      <p className="text-muted-foreground">
        Esta conversa é da empresa <span className="font-medium text-foreground">{organizationName}</span>.
        Arquivos, contratos, agenda e os outros módulos do lead abrem na empresa.
      </p>
      <Button size="sm" variant="outline" onClick={switchOrganization} disabled={isSwitching}>
        <BuildingIcon className="size-4" />
        Trocar para esta empresa
      </Button>
    </div>
  );
}
