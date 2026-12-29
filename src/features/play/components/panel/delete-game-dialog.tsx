"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useDeletePlayGame } from "../../hooks/use-play";

// Excluir um jogo apaga as jogadas: só quem criou exclui, digitando o nome do jogo para confirmar.

function normalizeName(name: string): string {
  return name.trim().replace(/\s+/g, " ").toLocaleLowerCase("pt-BR");
}

export function DeleteGameDialog({ gameId, gameName, isOpen, onOpenChange, onDeleted }: { gameId: string; gameName: string; isOpen: boolean; onOpenChange: (isOpen: boolean) => void; onDeleted: () => void }) {
  const [typedName, setTypedName] = useState("");
  const deleteGame = useDeletePlayGame();
  const isNameRight = normalizeName(typedName) === normalizeName(gameName);

  const handleDelete = () =>
    deleteGame.mutate(
      { gameId, confirmName: typedName },
      {
        onSuccess: () => {
          toast.success("Jogo excluído");
          onDeleted();
        },
        onError: (error) => toast.error(error.message || "Não foi possível excluir o jogo."),
      },
    );

  return (
    <Dialog
      open={isOpen}
      onOpenChange={(nextIsOpen) => {
        if (!nextIsOpen) setTypedName("");
        onOpenChange(nextIsOpen);
      }}
    >
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Excluir o jogo?</DialogTitle>
          <DialogDescription>As jogadas, o ranking e os aparelhos ligados só a este jogo somem junto. Não dá para desfazer.</DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          <Label htmlFor="delete-game-name">
            Para confirmar, digite <span className="font-semibold text-foreground">{gameName}</span>
          </Label>
          <Input id="delete-game-name" value={typedName} onChange={(event) => setTypedName(event.target.value)} autoComplete="off" placeholder={gameName} />
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button variant="destructive" disabled={!isNameRight || deleteGame.isPending} onClick={handleDelete}>
            Excluir jogo
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
