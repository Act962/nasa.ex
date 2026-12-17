"use client";

import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useActionChecklist } from "@/features/form/hooks/use-action-checklist";
import {
  listConditionFields,
  listFormSections,
} from "@/features/form/lib/build-action-checklist";
import { ChecklistItemEditor } from "./checklist-item-editor";
import { ChecklistSimulatorDialog } from "./checklist-simulator-dialog";

/** Checklist modelo do card, agrupado como vai sair no card (spec 0180, RF-6 e RF-8). */
export function ActionChecklistSection() {
  const checklistState = useActionChecklist();
  const { checklist, blockLayouts, members, hasWorkspace, isFull } = checklistState;
  const fields = listConditionFields(blockLayouts);
  const sections = listFormSections(blockLayouts);
  const sectionIds = new Set(sections.map((section) => section.id));

  const groups = [
    {
      key: "general",
      sectionId: null as string | null,
      title: "Geral (topo do checklist)",
      items: checklist.filter((item) => !item.sectionId || !sectionIds.has(item.sectionId)),
    },
    ...sections.map((section) => ({
      key: section.id,
      sectionId: section.id as string | null,
      title: section.title,
      items: checklist.filter((item) => item.sectionId === section.id),
    })),
  ];

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 space-y-0.5">
          <h4 className="text-sm font-medium">Checklist da tarefa</h4>
          <p className="text-xs text-muted-foreground">
            Cada seção do formulário vira um bloco do checklist. Use “Quando
            entra” para incluir a tarefa só com certa resposta.
          </p>
        </div>
        <ChecklistSimulatorDialog />
      </div>

      {sections.length === 0 && (
        <p className="rounded-md bg-muted/60 p-2 text-[11px] text-muted-foreground">
          Dica: adicione “Separador de página” no formulário para dividir o
          checklist em blocos (Instagram, WhatsApp, Tráfego...).
        </p>
      )}

      {groups.map((group) => (
        <div key={group.key} className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="truncate text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              {group.title}
            </span>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 shrink-0 gap-1 text-xs"
              disabled={isFull}
              onClick={() =>
                checklistState.addItem({
                  title: "",
                  sectionId: group.sectionId,
                  condition: null,
                  dueDate: null,
                  responsibleIds: [],
                })
              }
            >
              <Plus className="size-3.5" />
              Tarefa
            </Button>
          </div>
          {group.items.length === 0 ? (
            <p className="text-[11px] text-muted-foreground">Nenhuma tarefa neste bloco.</p>
          ) : (
            group.items.map((item) => (
              <ChecklistItemEditor
                key={item.id}
                item={item}
                fields={fields}
                members={members}
                hasWorkspace={hasWorkspace}
                sections={sections}
                allItems={checklist}
                onChange={(updates) => checklistState.updateItem(item.id, updates)}
                onRemove={() => checklistState.removeItem(item.id)}
                onMove={(direction) => checklistState.moveItem(item.id, direction)}
              />
            ))
          )}
        </div>
      ))}

      {isFull && (
        <p className="text-[11px] text-warning">Limite de 50 tarefas por formulário.</p>
      )}
    </div>
  );
}
