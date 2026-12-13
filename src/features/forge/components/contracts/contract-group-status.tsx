import { cn } from "@/lib/utils";
import { AlertTriangleIcon, MessageCircleIcon } from "lucide-react";

export interface ContractGroupFields {
  whatsappGroupName: string | null;
  whatsappGroupStatus: "CREATED" | "FAILED" | null;
  whatsappGroupError: string | null;
  isClientInWhatsappGroup: boolean | null;
}

/** Grupo do WhatsApp avisado pelo n8n (spec 0179, F2). Contrato sem aviso não mostra nada. */
export function ContractGroupStatus({ contract, className }: { contract: ContractGroupFields; className?: string }) {
  if (contract.whatsappGroupStatus === "FAILED") {
    return (
      <span
        className={cn("inline-flex min-w-0 items-center gap-1 text-warning", className)}
        title={contract.whatsappGroupError ?? undefined}
      >
        <AlertTriangleIcon className="size-3 shrink-0" />
        <span className="truncate">Grupo não criado: {contract.whatsappGroupError ?? "motivo não informado"}</span>
      </span>
    );
  }
  if (contract.whatsappGroupStatus !== "CREATED" || !contract.whatsappGroupName) return null;

  const clientState =
    contract.isClientInWhatsappGroup === false
      ? "cliente recebeu o link"
      : contract.isClientInWhatsappGroup
        ? "cliente no grupo"
        : null;
  return (
    <span className={cn("inline-flex min-w-0 items-center gap-1 text-success", className)} title={contract.whatsappGroupName}>
      <MessageCircleIcon className="size-3 shrink-0" />
      <span className="truncate">
        {contract.whatsappGroupName}
        {clientState && <span className="text-muted-foreground"> · {clientState}</span>}
      </span>
    </span>
  );
}
