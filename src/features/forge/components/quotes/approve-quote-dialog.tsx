"use client";

import { useState } from "react";
import { CheckCircle2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import { GUIDE_RESULT_KINDS } from "@/features/astro-guides/lib/result-kinds";
import { emitTourResult } from "@/features/tour/store";
import { useApproveForgeQuote } from "../../hooks/use-forge-quotes";

// Confirmação do "Aprovado" (spec 0162, RF-1 a RF-7): pede o prazo do serviço e diz o que vai acontecer.

const WARNING_MESSAGES: Record<string, string> = {
  no_payment_access: "A conta a receber não foi criada: você não tem acesso ao Financeiro desta empresa.",
  receivable_failed: "A conta a receber não foi criada. Clique em Aprovado de novo para tentar.",
  lead_update_failed: "O lead não foi marcado como ganho. Clique em Aprovado de novo para tentar.",
  notify_failed: "A O.S. foi criada, mas a equipe não recebeu o aviso.",
};

export function serviceOrderUrl(serviceOrder: { workspaceId: string; actionId: string }): string {
  return `/workspaces/${serviceOrder.workspaceId}?actionId=${serviceOrder.actionId}`;
}

interface ApproveQuoteDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  proposalId: string;
  number: number;
  initialDueDate: Date | null;
}

function toDateKey(date: Date | null): string {
  return date ? new Date(date).toISOString().slice(0, 10) : "";
}

function ApproveQuoteForm({ proposalId, number, initialDueDate, onClose }: Omit<ApproveQuoteDialogProps, "open" | "onOpenChange"> & { onClose: () => void }) {
  const approveQuote = useApproveForgeQuote();
  const [dueDateKey, setDueDateKey] = useState(toDateKey(initialDueDate));

  const handleApprove = () => {
    approveQuote.mutate(
      { proposalId, executionDueDate: dueDateKey || undefined },
      {
        onSuccess: (result) => {
          toast.success(result.isNew ? `Orçamento nº ${number} aprovado. A O.S. foi criada no Workspace.` : "Orçamento já aprovado: a O.S. continua a mesma.", {
            action: { label: "Abrir O.S.", onClick: () => window.open(serviceOrderUrl(result), "_self") },
          });
          result.warnings.forEach((warning) => toast.warning(WARNING_MESSAGES[warning] ?? warning));
          emitTourResult({ kind: GUIDE_RESULT_KINDS.forgeQuoteApproved });
          onClose();
        },
        onError: (error) => toast.error(error.message || "Não foi possível aprovar."),
      },
    );
  };

  return (
    <>
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2">
          <CheckCircle2 className="size-5 text-success" /> Aprovar orçamento nº {number}
        </DialogTitle>
        <DialogDescription>O cliente aprovou? Ao confirmar, o Órbita faz tudo de uma vez:</DialogDescription>
      </DialogHeader>
      <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
        <li>cria a <strong>O.S.</strong> no Workspace ligado ao funil do cliente, com uma subtarefa por item;</li>
        <li>lança a <strong>conta a receber</strong> no Financeiro, com vencimento no prazo do serviço;</li>
        <li>marca o lead como <strong>ganho</strong>.</li>
      </ul>
      <div className="space-y-1.5">
        <Label htmlFor="approve-due-date">Prazo do serviço completo</Label>
        <Input id="approve-due-date" type="date" value={dueDateKey} onChange={(event) => setDueDateKey(event.target.value)} />
        <p className="text-xs text-muted-foreground">Itens sem prazo próprio terminam nesta data.</p>
      </div>
      <DialogFooter>
        <Button className="h-11 w-full rounded-full" onClick={handleApprove} disabled={!dueDateKey || approveQuote.isPending}>
          {approveQuote.isPending && <Spinner className="size-4" isOnBrandColor />}
          Confirmar aprovação
        </Button>
      </DialogFooter>
    </>
  );
}

export function ApproveQuoteDialog({ open, onOpenChange, ...formProps }: ApproveQuoteDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="rounded-[24px] sm:max-w-md">
        <ApproveQuoteForm {...formProps} onClose={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}
