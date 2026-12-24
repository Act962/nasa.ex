"use client";

import { useState } from "react";
import { closestCenter, DndContext, type DragEndEvent, KeyboardSensor, PointerSensor, useSensor, useSensors } from "@dnd-kit/core";
import { restrictToVerticalAxis } from "@dnd-kit/modifiers";
import { arrayMove, SortableContext, sortableKeyboardCoordinates, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { ArrowDownIcon, ArrowUpIcon, EllipsisIcon, PencilIcon, PlusIcon, Trash2Icon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { type ClientJourneyStage, type ClientJourneyTemplateItem, useDeleteJourneyStage, useSaveJourneyStage } from "../../hooks/use-client-journey-config";
import { JOURNEY_PANEL_CLASS } from "../client-journey/journey-page";
import { ItemEditor, type ItemEditorContext } from "./item-editor";

// Uma etapa da jornada: nome, posição e os itens do checklist (spec 0193, RF-17).

interface StageEditorProps {
  stage: ClientJourneyStage;
  isFirst: boolean;
  isLast: boolean;
  isReordering: boolean;
  context: Omit<ItemEditorContext, "stageName" | "isSaving">;
  onMove: (direction: -1 | 1) => void;
}

export function StageEditor({ stage, isFirst, isLast, isReordering, context, onMove }: StageEditorProps) {
  const saveStage = useSaveJourneyStage();
  const deleteStage = useDeleteJourneyStage();
  const [isRenaming, setIsRenaming] = useState(false);
  const [name, setName] = useState(stage.name);
  const [openItemId, setOpenItemId] = useState<string | null>(null);
  const [newItem, setNewItem] = useState<(ClientJourneyTemplateItem) | null>(null);
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);
  // Ordem mostrada enquanto o servidor grava; volta a seguir o servidor quando a leitura nova chega.
  const [pendingItems, setPendingItems] = useState<ClientJourneyTemplateItem[] | null>(null);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const savedItems = pendingItems ?? stage.items;
  const items = newItem ? [...savedItems, newItem] : savedItems;

  const saveItems = (nextItems: ClientJourneyTemplateItem[], onSaved?: () => void) => {
    setPendingItems(nextItems);
    saveStage.mutate({ stageId: stage.id, items: { previous: savedItems, next: nextItems } }, { onSuccess: () => onSaved?.(), onSettled: () => setPendingItems(null) });
  };
  const saveItem = (saved: ClientJourneyTemplateItem, onSaved: () => void) => {
    const isNewItem = newItem !== null && saved.id === newItem.id;
    const nextItems = isNewItem ? [...savedItems, saved] : savedItems.map((item) => (item.id === saved.id ? saved : item));
    saveStage.mutate(
      { stageId: stage.id, items: { previous: savedItems, next: nextItems } },
      {
        onSuccess: () => {
          if (isNewItem) setNewItem(null);
          toast.success("Item salvo");
          onSaved();
        },
      },
    );
  };
  const removeItem = (itemId: string) => {
    setOpenItemId(null);
    if (newItem?.id === itemId) return setNewItem(null);
    saveItems(savedItems.filter((item) => item.id !== itemId), () => toast.success("Item apagado"));
  };
  const addItem = () => {
    const item = newItem ?? { id: crypto.randomUUID(), title: "" };
    setNewItem(item);
    setOpenItemId(item.id);
  };
  const handleDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id || newItem) return;
    const from = savedItems.findIndex((item) => item.id === active.id);
    const to = savedItems.findIndex((item) => item.id === over.id);
    if (from >= 0 && to >= 0) saveItems(arrayMove(savedItems, from, to));
  };
  const rename = () => {
    setIsRenaming(false);
    const nextName = name.trim();
    if (!nextName || nextName === stage.name) return setName(stage.name);
    saveStage.mutate({ stageId: stage.id, name: nextName }, { onError: () => setName(stage.name) });
  };

  return (
    <section className={JOURNEY_PANEL_CLASS}>
      <div className="flex min-h-16 items-center gap-2 px-4 @2xl:px-5">
        {isRenaming ? (
          <Input
            autoFocus
            value={name}
            onChange={(event) => setName(event.target.value)}
            onBlur={rename}
            onKeyDown={(event) => event.key === "Enter" && event.currentTarget.blur()}
            maxLength={80}
            aria-label="Nome da etapa"
            className="min-w-0 flex-1"
          />
        ) : (
          <div className="min-w-0 flex-1">
            <h3 className="truncate text-lg font-semibold">{stage.name}</h3>
            {stage.clientCount > 0 && (
              <p className="text-[13px] text-muted-foreground">
                {stage.clientCount} {stage.clientCount === 1 ? "cliente aqui" : "clientes aqui"}. Mudar a mensagem vale para todos; os outros campos, só para quem entrar na jornada depois.
              </p>
            )}
          </div>
        )}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button type="button" variant="ghost" size="icon" aria-label="Opções da etapa">
              <EllipsisIcon />
            </Button>
          </DropdownMenuTrigger>
          {/* Sem devolver o foco ao botão: ele tiraria o foco do campo de renomear. */}
          <DropdownMenuContent align="end" onCloseAutoFocus={(event) => event.preventDefault()}>
            <DropdownMenuItem onSelect={() => setIsRenaming(true)}>
              <PencilIcon />
              Renomear
            </DropdownMenuItem>
            <DropdownMenuItem disabled={isFirst || isReordering} onSelect={() => onMove(-1)}>
              <ArrowUpIcon />
              Mover para antes
            </DropdownMenuItem>
            <DropdownMenuItem disabled={isLast || isReordering} onSelect={() => onMove(1)}>
              <ArrowDownIcon />
              Mover para depois
            </DropdownMenuItem>
            <DropdownMenuItem variant="destructive" disabled={stage.clientCount > 0} onSelect={() => setIsDeleteOpen(true)}>
              <Trash2Icon />
              {stage.clientCount > 0 ? "Apagar (mova os clientes antes)" : "Apagar etapa"}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <DndContext sensors={sensors} collisionDetection={closestCenter} modifiers={[restrictToVerticalAxis]} onDragEnd={handleDragEnd}>
        <SortableContext items={items.map((item) => item.id)} strategy={verticalListSortingStrategy}>
          <ul>
            {items.map((item) => (
              <ItemEditor
                // Recria o rascunho quando o item salvo muda.
                key={`${item.id}-${JSON.stringify(item)}`}
                item={item}
                isOpen={openItemId === item.id}
                isNew={newItem?.id === item.id}
                context={{ ...context, stageName: stage.name, isSaving: saveStage.isPending }}
                onToggle={() => setOpenItemId((current) => (current === item.id ? null : item.id))}
                onSave={saveItem}
                onRemove={() => removeItem(item.id)}
              />
            ))}
          </ul>
        </SortableContext>
      </DndContext>
      <div className="border-t px-2 py-2 @2xl:px-3">
        <Button type="button" variant="ghost" className="text-muted-foreground" onClick={addItem}>
          <PlusIcon />
          Adicionar item
        </Button>
      </div>

      <ConfirmDialog
        isOpen={isDeleteOpen}
        title={`Apagar a etapa “${stage.name}”?`}
        description="Os itens e as mensagens dela também são apagados. Não dá para desfazer."
        confirmText="Apagar etapa"
        isDangerous
        isLoading={deleteStage.isPending}
        onCancel={() => setIsDeleteOpen(false)}
        onConfirm={() => deleteStage.mutate({ stageId: stage.id }, { onSettled: () => setIsDeleteOpen(false) })}
      />
    </section>
  );
}
