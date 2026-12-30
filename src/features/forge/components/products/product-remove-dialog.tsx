"use client";

import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { AlertDialog, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { useArchiveForgeProduct, useDeleteForgeProduct, useForgeProductUsage, useRestoreForgeProduct } from "../../hooks/use-forge";

// Remover produto (spec 0212): em proposta não se apaga; mostra em quantas e em quais e oferece arquivar.

const STATUS_LABEL: Record<string, string> = {
  RASCUNHO: "Rascunho",
  ENVIADA: "Enviada",
  VISUALIZADA: "Visualizada",
  APROVADA: "Aprovada",
  PAGA: "Paga",
  EXPIRADA: "Expirada",
  CANCELADA: "Cancelada",
};

export function ProductRemoveDialog({ product, onClose }: { product: { id: string; name: string; archivedAt?: Date | null } | null; onClose: () => void }) {
  const { data: usage, isLoading } = useForgeProductUsage(product?.id ?? null);
  const deleteProduct = useDeleteForgeProduct();
  const archiveProduct = useArchiveForgeProduct();
  const restoreProduct = useRestoreForgeProduct();
  const isBusy = deleteProduct.isPending || archiveProduct.isPending || restoreProduct.isPending;
  const isArchived = Boolean(product?.archivedAt);
  const proposalCount = usage?.proposalCount ?? 0;

  const run = (action: "delete" | "archive" | "restore") => {
    if (!product) return;
    const mutation = action === "delete" ? deleteProduct : action === "archive" ? archiveProduct : restoreProduct;
    const successText = action === "delete" ? "Produto removido" : action === "archive" ? "Produto arquivado" : "Produto restaurado";
    mutation.mutate(
      { id: product.id },
      {
        onSuccess: () => {
          toast.success(successText);
          onClose();
        },
        onError: (error) => toast.error(error.message || "Não deu para concluir. Tente de novo."),
      },
    );
  };

  return (
    <AlertDialog open={Boolean(product)} onOpenChange={(isOpen) => !isOpen && onClose()}>
      <AlertDialogContent className="max-h-[95dvh] overflow-y-auto">
        <AlertDialogHeader>
          <AlertDialogTitle>
            {isLoading ? "Conferindo propostas…" : proposalCount > 0 ? `"${product?.name}" está em ${proposalCount} ${proposalCount === 1 ? "proposta" : "propostas"}` : isArchived ? "Produto arquivado" : "Remover produto?"}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {isLoading
              ? "Um instante."
              : proposalCount > 0
                ? isArchived
                  ? "Ele não pode ser excluído porque as propostas usam este item. Você pode restaurá-lo para voltar à lista."
                  : "Ele não pode ser excluído porque as propostas usam este item. Arquive para tirar da lista e das propostas novas; as propostas antigas continuam com ele."
                : isArchived
                  ? "Restaure para voltar à lista, ou remova de vez. Remover não pode ser desfeito."
                  : "Esta ação não pode ser desfeita."}
          </AlertDialogDescription>
        </AlertDialogHeader>

        {usage && usage.proposals.length > 0 ? (
          <ul className="divide-y rounded-xl border text-sm">
            {usage.proposals.map((proposal) => (
              <li key={proposal.id} className="flex items-center justify-between gap-3 px-3 py-2">
                <span className="min-w-0 truncate">
                  <span className="font-semibold">Nº {proposal.number}</span> · {proposal.title}
                </span>
                <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">{STATUS_LABEL[proposal.status] ?? proposal.status}</span>
              </li>
            ))}
            {proposalCount > usage.proposals.length ? <li className="px-3 py-2 text-xs text-muted-foreground">e mais {proposalCount - usage.proposals.length}</li> : null}
          </ul>
        ) : null}

        <AlertDialogFooter>
          <Button variant="outline" onClick={onClose} disabled={isBusy}>
            Cancelar
          </Button>
          {isArchived ? (
            <Button variant="outline" onClick={() => run("restore")} disabled={isBusy || isLoading}>
              Restaurar
            </Button>
          ) : null}
          {!isLoading && proposalCount > 0 && !isArchived ? (
            <Button onClick={() => run("archive")} disabled={isBusy}>
              Arquivar
            </Button>
          ) : null}
          {!isLoading && proposalCount === 0 ? (
            <Button variant="destructive" onClick={() => run("delete")} disabled={isBusy}>
              Remover
            </Button>
          ) : null}
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
