"use client";

import { useState } from "react";
import dayjs from "dayjs";
import { FlaskConical } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useActionChecklist } from "@/features/form/hooks/use-action-checklist";
import { buildResponseSummary } from "@/features/form/lib/build-response-summary";
import {
  buildChecklistPlan,
  listConditionFields,
  type ConditionField,
  type PlannedChecklistItem,
} from "@/features/form/lib/build-action-checklist";

const NO_ANSWER = "__empty__";

function AnswerInput({
  field,
  value,
  onChange,
}: {
  field: ConditionField;
  value: string;
  onChange: (value: string) => void;
}) {
  if (field.blockType === "Checkbox" && field.options.length > 0) {
    const selected = value ? value.split(",") : [];
    return (
      <div className="flex flex-wrap gap-x-3 gap-y-1">
        {field.options.map((option) => (
          <label key={option} className="flex items-center gap-1.5 text-xs">
            <Checkbox
              checked={selected.includes(option)}
              onCheckedChange={(checked) =>
                onChange(
                  (checked === true
                    ? [...selected, option]
                    : selected.filter((selectedOption) => selectedOption !== option)
                  ).join(","),
                )
              }
            />
            {option}
          </label>
        ))}
      </div>
    );
  }
  if (field.options.length > 0) {
    return (
      <Select value={value || NO_ANSWER} onValueChange={(next) => onChange(next === NO_ANSWER ? "" : next)}>
        <SelectTrigger className="h-8 w-full text-xs">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={NO_ANSWER}>Sem resposta</SelectItem>
          {field.options.map((option) => (
            <SelectItem key={option} value={option}>
              {option}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    );
  }
  return (
    <Input
      value={value}
      placeholder="Sem resposta"
      className="h-8 text-xs"
      onChange={(event) => onChange(event.target.value)}
    />
  );
}

function PlannedItemRow({
  item,
  memberNames,
}: {
  item: PlannedChecklistItem;
  memberNames: Map<string, string>;
}) {
  const responsibles = item.responsibleIds
    .map((userId) => memberNames.get(userId))
    .filter(Boolean)
    .join(", ");
  return (
    <li className="flex flex-wrap items-baseline gap-x-2 text-sm">
      <span>☐ {item.title}</span>
      {item.finishDate && (
        <span className="text-[11px] text-muted-foreground">
          até {dayjs(item.finishDate).format("DD/MM")}
        </span>
      )}
      {responsibles && <span className="text-[11px] text-muted-foreground">· {responsibles}</span>}
    </li>
  );
}

/** Mostra o checklist que uma resposta de teste geraria (spec 0180, RF-11). */
export function ChecklistSimulatorDialog() {
  const { checklist, descriptionFieldIds, blockLayouts, members } = useActionChecklist();
  const [answers, setAnswers] = useState<Record<string, string>>({});

  const conditionFieldIds = new Set([
    ...checklist.flatMap((item) => (item.condition ? [item.condition.blockId] : [])),
    ...descriptionFieldIds,
  ]);
  const fields = listConditionFields(blockLayouts).filter((field) =>
    conditionFieldIds.has(field.id),
  );
  const plan = buildChecklistPlan({
    checklist,
    jsonBlock: blockLayouts,
    response: answers,
    now: dayjs(),
  });
  const summaryRows = buildResponseSummary({
    fieldIds: descriptionFieldIds,
    jsonBlock: blockLayouts,
    response: answers,
  });
  const memberNames = new Map(members.map((member) => [member.id, member.name]));
  const totalItems = plan.ungrouped.length + plan.groups.reduce((sum, group) => sum + group.items.length, 0);

  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button type="button" variant="outline" size="sm" className="h-7 gap-1 text-xs" disabled={checklist.length === 0 && descriptionFieldIds.length === 0}>
          <FlaskConical className="size-3.5" />
          Simular
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Simular o checklist</DialogTitle>
          <DialogDescription>
            Escolha respostas de teste e veja as tarefas que o card receberia.
            Nada é gravado.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-4 md:grid-cols-2">
          <div className="space-y-3">
            <h4 className="text-xs font-semibold uppercase text-muted-foreground">Respostas de teste</h4>
            {fields.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                Nenhuma tarefa depende de resposta e nenhuma resposta vai para a descrição.
              </p>
            ) : (
              fields.map((field) => (
                <div key={field.id} className="space-y-1">
                  <span className="text-xs font-medium">{field.label}</span>
                  <AnswerInput
                    field={field}
                    value={answers[field.id] ?? ""}
                    onChange={(value) => setAnswers((current) => ({ ...current, [field.id]: value }))}
                  />
                </div>
              ))
            )}
          </div>

          <div className="space-y-3 rounded-md border p-3">
            <h4 className="text-xs font-semibold uppercase text-muted-foreground">
              Card gerado · {totalItems} tarefa{totalItems === 1 ? "" : "s"}
            </h4>
            {summaryRows.length > 0 && (
              <div className="space-y-1 border-b pb-2">
                <span className="text-xs font-semibold">Descrição</span>
                <ul className="space-y-0.5 text-xs">
                  {summaryRows.map((row, index) => (
                    <li key={`${index}-${row.label}`}>
                      <span className="font-medium">{row.label}:</span> {row.answer}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {totalItems === 0 && <p className="text-xs text-muted-foreground">Nenhuma tarefa entraria.</p>}
            {plan.ungrouped.length > 0 && (
              <ul className="space-y-1">
                {plan.ungrouped.map((item) => (
                  <PlannedItemRow key={item.templateId} item={item} memberNames={memberNames} />
                ))}
              </ul>
            )}
            {plan.groups.map((group) => (
              <div key={group.sectionId} className="space-y-1">
                <span className="text-xs font-semibold">{group.title}</span>
                <ul className="space-y-1 pl-2">
                  {group.items.map((item) => (
                    <PlannedItemRow key={item.templateId} item={item} memberNames={memberNames} />
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
