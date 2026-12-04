"use client";

import { useState } from "react";
import { toast } from "sonner";
import { OrbitaSpinner } from "@/components/orbita-spinner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useRejectPublicProposal } from "@/features/forge/hooks/use-forge-public-proposal";

/** "Não tenho interesse" da proposta pública (spec 0159, RF-7): avisa a empresa, com motivo opcional. */
export function RejectButton({ token }: { token: string }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [isDone, setIsDone] = useState(false);
  const rejectMutation = useRejectPublicProposal();

  if (isDone) {
    return <p className="text-center text-sm opacity-70">Recebemos sua resposta. Obrigado pelo retorno!</p>;
  }

  const handleConfirm = () => {
    rejectMutation.mutate(
      { token, reason: reason.trim() || undefined },
      {
        onSuccess: () => {
          setOpen(false);
          setIsDone(true);
        },
        onError: (error) => toast.error(error instanceof Error ? error.message : "Não foi possível enviar sua resposta"),
      },
    );
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="mt-2 w-full text-center text-sm opacity-60 underline-offset-4 hover:underline hover:opacity-90 forge-no-print"
      >
        Não tenho interesse
      </button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Recusar a proposta</DialogTitle>
            <DialogDescription>Se puder, conte o motivo. Isso nos ajuda a melhorar.</DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="reject-reason">Motivo (opcional)</Label>
            <Textarea
              id="reject-reason"
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              maxLength={1000}
              placeholder="Ex.: o valor ficou acima do que planejei"
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)} disabled={rejectMutation.isPending}>
              Voltar
            </Button>
            <Button type="button" variant="destructive" onClick={handleConfirm} disabled={rejectMutation.isPending}>
              {rejectMutation.isPending ? <OrbitaSpinner className="mr-2 size-4" /> : null}
              Recusar proposta
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
