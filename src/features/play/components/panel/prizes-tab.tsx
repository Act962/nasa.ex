"use client";

import { useState } from "react";
import { toast } from "sonner";
import { ArrowDownIcon, ArrowUpIcon, PlusIcon, Trash2Icon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { useDeletePlayPrize, useReorderPlayPrizes, useSavePlayPrize } from "../../hooks/use-play";
import { MediaField } from "./media-field";

// Prêmios com chance e estoque (spec 0204, RF-4).

export type PrizeRow = {
  id: string;
  name: string;
  imageUrl: string | null;
  color: string | null;
  weight: number;
  stockTotal: number | null;
  stockLeft: number | null;
  isLosing: boolean;
  isActive: boolean;
  order: number;
};

export function PrizesTab({ gameId, prizes }: { gameId: string; prizes: PrizeRow[] }) {
  const totalWeight = prizes.filter((prize) => prize.isActive).reduce((sum, prize) => sum + prize.weight, 0);
  const reorderPrizes = useReorderPlayPrizes();

  // A ordem da lista é a ordem das fatias da roleta e das casas do Plinko.
  const handleMove = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= prizes.length) return;
    const prizeIds = prizes.map((prize) => prize.id);
    [prizeIds[index], prizeIds[target]] = [prizeIds[target], prizeIds[index]];
    reorderPrizes.mutate({ gameId, prizeIds }, { onError: (error) => toast.error(error.message) });
  };
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">
        A <b>chance</b> é relativa: um prêmio com chance 2 sai o dobro de vezes de um com chance 1. Estoque vazio = ilimitado. Quando o estoque acaba, o prêmio para de sair.
      </p>
      {prizes.map((prize, index) => (
        <PrizeEditor
          key={prize.id}
          gameId={gameId}
          prize={prize}
          totalWeight={totalWeight}
          canMoveUp={index > 0}
          canMoveDown={index < prizes.length - 1}
          isMoving={reorderPrizes.isPending}
          onMove={(direction) => handleMove(index, direction)}
        />
      ))}
      <NewPrizeButton gameId={gameId} nextOrder={prizes.length} />
    </div>
  );
}

type PrizeEditorProps = {
  gameId: string;
  prize: PrizeRow;
  totalWeight: number;
  canMoveUp: boolean;
  canMoveDown: boolean;
  isMoving: boolean;
  onMove: (direction: -1 | 1) => void;
};

function PrizeEditor({ gameId, prize, totalWeight, canMoveUp, canMoveDown, isMoving, onMove }: PrizeEditorProps) {
  const savePrize = useSavePlayPrize();
  const deletePrize = useDeletePlayPrize();
  const [draft, setDraft] = useState(prize);
  // A ordem muda pelas setas, não pelo rascunho: não conta como alteração a salvar.
  const isDirty = JSON.stringify({ ...draft, order: 0 }) !== JSON.stringify({ ...prize, order: 0 });
  const chance = totalWeight > 0 && draft.isActive ? Math.round((draft.weight / totalWeight) * 100) : 0;

  const handleSave = () => {
    if (!draft.name.trim()) return toast.error("Dê um nome ao prêmio.");
    savePrize.mutate(
      {
        gameId,
        prizeId: prize.id,
        name: draft.name,
        imageUrl: draft.imageUrl,
        color: draft.color,
        weight: draft.weight,
        stockTotal: draft.stockTotal,
        isLosing: draft.isLosing,
        isActive: draft.isActive,
        order: prize.order,
      },
      { onSuccess: () => toast.success("Prêmio salvo"), onError: (error) => toast.error(error.message) },
    );
  };

  const handleDelete = () =>
    deletePrize.mutate(
      { prizeId: prize.id },
      { onSuccess: ({ deactivated }) => toast.success(deactivated ? "Prêmio desativado (já tinha jogadas)" : "Prêmio excluído") },
    );

  return (
    <div className={`grid gap-3 rounded-xl border p-4 md:grid-cols-[1.4fr_1fr_1fr_auto] ${draft.isActive ? "" : "opacity-60"}`}>
      <div className="space-y-2">
        <div className="flex items-center gap-2">
          <input type="color" value={draft.color ?? "#2563eb"} onChange={(event) => setDraft({ ...draft, color: event.target.value })} className="size-9 shrink-0 cursor-pointer rounded border" aria-label="Cor da fatia" />
          <Input value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} maxLength={60} />
        </div>
        <MediaField label="Imagem" value={draft.imageUrl} onChange={(imageUrl) => setDraft({ ...draft, imageUrl })} />
      </div>
      <div className="space-y-1">
        <p className="text-xs text-muted-foreground">Chance ({chance}%)</p>
        <Input type="number" min={0} value={draft.weight} onChange={(event) => setDraft({ ...draft, weight: Math.max(0, Number(event.target.value) || 0) })} />
        <label className="flex items-center gap-2 pt-1 text-xs">
          <Switch checked={draft.isLosing} onCheckedChange={(isLosing) => setDraft({ ...draft, isLosing, stockTotal: isLosing ? null : draft.stockTotal })} />
          “Não foi dessa vez”
        </label>
      </div>
      <div className="space-y-1">
        <p className="text-xs text-muted-foreground">Estoque {prize.stockTotal !== null ? `(restam ${prize.stockLeft ?? 0})` : "(ilimitado)"}</p>
        <Input
          type="number"
          min={0}
          disabled={draft.isLosing}
          placeholder="Ilimitado"
          value={draft.stockTotal ?? ""}
          onChange={(event) => setDraft({ ...draft, stockTotal: event.target.value === "" ? null : Math.max(0, Number(event.target.value) || 0) })}
        />
        <label className="flex items-center gap-2 pt-1 text-xs">
          <Switch checked={draft.isActive} onCheckedChange={(isActive) => setDraft({ ...draft, isActive })} />
          Ativo
        </label>
      </div>
      <div className="flex items-start gap-1 md:flex-col">
        <div className="flex gap-1">
          <Button size="icon" variant="ghost" className="size-8" onClick={() => onMove(-1)} disabled={!canMoveUp || isMoving} aria-label="Subir prêmio" title="Subir">
            <ArrowUpIcon className="size-4" />
          </Button>
          <Button size="icon" variant="ghost" className="size-8" onClick={() => onMove(1)} disabled={!canMoveDown || isMoving} aria-label="Descer prêmio" title="Descer">
            <ArrowDownIcon className="size-4" />
          </Button>
        </div>
        <Button size="sm" onClick={handleSave} disabled={!isDirty || savePrize.isPending}>
          Salvar
        </Button>
        <Button size="icon" variant="ghost" onClick={handleDelete} aria-label="Excluir prêmio">
          <Trash2Icon className="size-4" />
        </Button>
      </div>
    </div>
  );
}

function NewPrizeButton({ gameId, nextOrder }: { gameId: string; nextOrder: number }) {
  const savePrize = useSavePlayPrize();
  return (
    <Button
      variant="outline"
      onClick={() =>
        savePrize.mutate(
          { gameId, name: "Novo prêmio", weight: 1, stockTotal: 10, isLosing: false, isActive: true, order: nextOrder, color: "#10b981" },
          { onError: (error) => toast.error(error.message) },
        )
      }
      disabled={savePrize.isPending}
    >
      <PlusIcon className="size-4" /> Adicionar prêmio
    </Button>
  );
}
