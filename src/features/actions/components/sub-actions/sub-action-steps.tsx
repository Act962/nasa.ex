"use client";

import { useState } from "react";
import { CheckIcon, XIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";
import { useSubActionSteps } from "../../hooks/use-sub-action-steps";

// Subitens de um item, iguais no card do Workspace e na ficha do cliente (spec 0193, RF-27).

export interface SubActionStepItem {
  id: string;
  title: string;
  isDone: boolean;
}

/** "1 de 3" para a linha fechada; vazio quando o item não tem subitens. */
export function stepsProgress(steps: SubActionStepItem[] | undefined): string | null {
  return steps?.length ? `${steps.filter((step) => step.isDone).length} de ${steps.length}` : null;
}

export function SubActionSteps({ subActionId, steps, canEdit = true }: { subActionId: string; steps: SubActionStepItem[]; canEdit?: boolean }) {
  const { createStep, updateStep, deleteStep } = useSubActionSteps();
  const [newTitle, setNewTitle] = useState("");

  const addStep = () => {
    const title = newTitle.trim();
    if (!title || createStep.isPending) return;
    createStep.mutate({ subActionId, title }, { onSuccess: () => setNewTitle("") });
  };

  return (
    <div>
      <ul>
        {steps.map((step) => (
          <li key={step.id} className="group/step flex items-center gap-2 py-1">
            <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-sm">
              <Checkbox
                className="size-4 data-[state=unchecked]:ring-1 data-[state=unchecked]:ring-foreground/25"
                checked={step.isDone}
                disabled={!canEdit || updateStep.isPending}
                onCheckedChange={(checked) => updateStep.mutate({ stepId: step.id, isDone: checked === true })}
              />
              <span className={cn("min-w-0 flex-1 break-words", step.isDone && "text-foreground/60 line-through")}>{step.title}</span>
            </label>
            {canEdit && <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              className="shrink-0 text-muted-foreground lg:opacity-0 lg:group-hover/step:opacity-100 lg:focus-visible:opacity-100"
              disabled={deleteStep.isPending}
              onClick={() => deleteStep.mutate({ stepId: step.id })}
              aria-label={`Apagar o subitem ${step.title}`}
            >
              <XIcon className="size-3.5" />
            </Button>}
          </li>
        ))}
      </ul>
      {canEdit && <div className="mt-1 flex items-center gap-2">
        <Input
          value={newTitle}
          onChange={(event) => setNewTitle(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== "Enter") return;
            event.preventDefault();
            addStep();
          }}
          maxLength={200}
          enterKeyHint="done"
          placeholder="Escreva um subitem"
          aria-label="Novo subitem"
          className="h-9 min-w-0 flex-1 bg-background text-sm placeholder:text-foreground/60"
        />
        {/* No celular, só o ícone: o campo precisa do espaço. */}
        <Button
          type="button"
          className="size-9 shrink-0 p-0 sm:w-auto sm:px-4"
          disabled={!newTitle.trim() || createStep.isPending}
          onClick={addStep}
          aria-label="Salvar subitem"
        >
          {createStep.isPending ? <Spinner className="sm:hidden" /> : <CheckIcon className="sm:hidden" />}
          <span className="hidden sm:inline">{createStep.isPending ? "Salvando" : "Adicionar"}</span>
        </Button>
      </div>}
    </div>
  );
}
