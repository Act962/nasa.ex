"use client";

import { ListChecks, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useActionChecklist } from "@/features/form/hooks/use-action-checklist";
import {
  listConditionFields,
  readOptionLabels,
} from "@/features/form/lib/build-action-checklist";
import type { FormBlockInstance } from "@/features/form/types";
import { ChecklistItemEditor } from "./checklist-item-editor";

function PanelHeader({ title, hint }: { title: string; hint: string }) {
  return (
    <div className="space-y-0.5">
      <h4 className="flex items-center gap-1.5 text-sm font-medium">
        <ListChecks className="size-4" />
        {title}
      </h4>
      <p className="text-[11px] text-muted-foreground">{hint}</p>
    </div>
  );
}

function DisabledHint({ isEnabled }: { isEnabled: boolean }) {
  if (isEnabled) return null;
  return (
    <p className="rounded-md bg-muted/60 p-2 text-[11px] text-muted-foreground">
      Ligue “Gerar tarefas” nas configurações do formulário para estas tarefas
      irem para o card.
    </p>
  );
}

/** Tarefas do bloco do checklist que esta seção gera (spec 0180, RF-9). */
export function SectionTasksPanel({ sectionId }: { sectionId: string }) {
  const checklistState = useActionChecklist();
  if (!checklistState.hasSettings) return null;
  const fields = listConditionFields(checklistState.blockLayouts);
  const sectionItems = checklistState.checklist.filter((item) => item.sectionId === sectionId);

  return (
    <div className="mx-4 mt-6 space-y-2 border-t pt-4">
      <PanelHeader
        title="Tarefas desta seção"
        hint="Viram um bloco do checklist do card, com o título da seção."
      />
      <DisabledHint isEnabled={checklistState.isEnabled} />
      {sectionItems.map((item) => (
        <ChecklistItemEditor
          key={item.id}
          item={item}
          fields={fields}
          members={checklistState.members}
          hasWorkspace={checklistState.hasWorkspace}
          allItems={checklistState.checklist}
          onChange={(updates) => checklistState.updateItem(item.id, updates)}
          onRemove={() => checklistState.removeItem(item.id)}
          onMove={(direction) => checklistState.moveItem(item.id, direction)}
        />
      ))}
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="h-8 w-full gap-1 text-xs"
        disabled={checklistState.isFull}
        onClick={() =>
          checklistState.addItem({
            title: "",
            sectionId,
            condition: null,
            dueDate: null,
            responsibleIds: [],
          })
        }
      >
        <Plus className="size-3.5" />
        Adicionar tarefa
      </Button>
    </div>
  );
}

/**
 * Tarefas geradas por cada opção da pergunta (spec 0180, RF-10). É um atalho:
 * a tarefa é um item do checklist com condição naquela opção.
 */
export function OptionTasksPanel({ blockInstance }: { blockInstance: FormBlockInstance }) {
  const checklistState = useActionChecklist();
  if (!checklistState.hasSettings) return null;

  const options = readOptionLabels(blockInstance.blockType, blockInstance.attributes);
  const operator = blockInstance.blockType === "Checkbox" ? "contains" : "equals";
  const fields = listConditionFields(checklistState.blockLayouts);
  const questionItems = checklistState.checklist.filter(
    (item) =>
      item.condition?.blockId === blockInstance.id &&
      (item.condition.operator === "equals" || item.condition.operator === "contains"),
  );
  const normalize = (text: string | null) => (text ?? "").trim().toLowerCase();
  const orphanItems = questionItems.filter(
    (item) =>
      !options.some((option) => normalize(option) === normalize(item.condition?.value ?? null)),
  );

  const renderItem = (item: (typeof questionItems)[number], isConditionLocked: boolean) => (
    <ChecklistItemEditor
      key={item.id}
      item={item}
      fields={fields}
      members={checklistState.members}
      hasWorkspace={checklistState.hasWorkspace}
      allItems={checklistState.checklist}
      isConditionLocked={isConditionLocked}
      onChange={(updates) => checklistState.updateItem(item.id, updates)}
      onRemove={() => checklistState.removeItem(item.id)}
    />
  );

  return (
    <div className="mx-4 mt-6 space-y-2 border-t pt-4">
      <PanelHeader
        title="Tarefas por resposta"
        hint="Quando o cliente escolher a opção, a tarefa entra no checklist do card."
      />
      <DisabledHint isEnabled={checklistState.isEnabled} />
      {options.map((option) => {
        const optionItems = questionItems.filter(
          (item) => normalize(item.condition?.value ?? null) === normalize(option),
        );
        return (
          <div key={option} className="space-y-1.5 rounded-md border border-dashed p-2">
            <div className="flex items-center justify-between gap-2">
              <span className="min-w-0 truncate text-xs font-medium">{option}</span>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 shrink-0 gap-1 text-xs"
                disabled={checklistState.isFull}
                onClick={() =>
                  checklistState.addItem({
                    title: "",
                    sectionId: null,
                    condition: { blockId: blockInstance.id, operator, value: option },
                    dueDate: null,
                    responsibleIds: [],
                  })
                }
              >
                <Plus className="size-3.5" />
                Tarefa
              </Button>
            </div>
            {optionItems.map((item) => renderItem(item, true))}
          </div>
        );
      })}
      {orphanItems.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-[11px] text-destructive">
            Tarefas de opções que não existem mais: troque a opção ou remova.
          </p>
          {orphanItems.map((item) => renderItem(item, false))}
        </div>
      )}
    </div>
  );
}
