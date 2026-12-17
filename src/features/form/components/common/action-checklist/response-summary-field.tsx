"use client";

import { LockKeyhole } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldLabel } from "@/components/ui/field";
import { listSummaryFields } from "@/features/form/lib/build-response-summary";
import { DESCRIPTION_MAX_FIELDS } from "@/features/form/lib/generate-actions-config";
import { cn } from "@/lib/utils";

type ResponseSummaryFieldProps = {
  blockLayouts: unknown;
  selectedIds: string[];
  onChange: (fieldIds: string[]) => void;
};

/** Perguntas cujas respostas vão para a descrição do card (spec 0180, fase 2). */
export function ResponseSummaryField({ blockLayouts, selectedIds, onChange }: ResponseSummaryFieldProps) {
  const fields = listSummaryFields(blockLayouts);
  const isFull = selectedIds.length >= DESCRIPTION_MAX_FIELDS;

  // Guarda na ordem do formulário, para a descrição sair na mesma ordem das perguntas.
  const toggle = (fieldId: string, shouldAdd: boolean) => {
    const next = new Set(selectedIds);
    if (shouldAdd) next.add(fieldId);
    else next.delete(fieldId);
    onChange(fields.map((field) => field.id).filter((id) => next.has(id)));
  };

  return (
    <Field>
      <FieldLabel>Resumo da resposta na descrição</FieldLabel>
      <p className="text-xs text-muted-foreground">
        As respostas marcadas aparecem na descrição do card, para quem pega a tarefa não precisar abrir o formulário.
      </p>
      {fields.length === 0 ? (
        <p className="text-xs text-muted-foreground">O formulário ainda não tem perguntas.</p>
      ) : (
        <div className="max-h-52 space-y-1.5 overflow-y-auto rounded-md border p-2">
          {fields.map((field) => {
            const isChecked = selectedIds.includes(field.id);
            const isBlocked = field.isSecret || (!isChecked && isFull);
            return (
              <label
                key={field.id}
                className={cn("flex items-center gap-2 text-sm", isBlocked && "opacity-60")}
              >
                <Checkbox
                  checked={isChecked && !field.isSecret}
                  disabled={isBlocked}
                  onCheckedChange={(checked) => toggle(field.id, checked === true)}
                />
                <span className="min-w-0 flex-1 truncate">{field.label}</span>
                {field.isSecret && (
                  <span className="flex shrink-0 items-center gap-1 text-[11px] text-muted-foreground">
                    <LockKeyhole className="size-3" />
                    Senha não vai para o card
                  </span>
                )}
              </label>
            );
          })}
        </div>
      )}
    </Field>
  );
}
