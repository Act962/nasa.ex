"use client";

import { useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  CalendarClock,
  ChevronDown,
  GitBranch,
  Trash2,
  Users,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import type { ChecklistMember } from "@/features/form/hooks/use-action-checklist";
import type { ConditionField, FormSection } from "@/features/form/lib/build-action-checklist";
import {
  CHECKLIST_ITEM_TITLE_MAX,
  CHECKLIST_MAX_RESPONSIBLES,
  type ChecklistCondition,
  type ChecklistConditionOperator,
  type ChecklistDueDate,
  type ChecklistItemTemplate,
} from "@/features/form/lib/generate-actions-config";

const ALWAYS = "__always__";
const GENERAL = "__general__";
const NO_DUE = "__none__";

export const OPERATOR_LABELS: Record<ChecklistConditionOperator, string> = {
  equals: "é igual a",
  contains: "contém",
  filled: "foi preenchida",
  empty: "ficou vazia",
};

const UNTITLED_TASK = "tarefa sem título";

function plural(days: number): string {
  return `${days} dia${days === 1 ? "" : "s"}`;
}

export function describeDueDate(
  preset: ChecklistDueDate | null,
  allItems: ChecklistItemTemplate[] = [],
): string | null {
  if (!preset) return null;
  switch (preset.preset) {
    case "today":
      return "Hoje";
    case "tomorrow":
      return "Amanhã";
    case "end_of_week":
      return "Fim da semana";
    case "in_days":
      return `Em ${plural(preset.days)}`;
    case "after_item": {
      const base = allItems.find((candidate) => candidate.id === preset.itemId);
      return `${plural(preset.days)} depois de “${base?.title.trim() || UNTITLED_TASK}”`;
    }
    default:
      return null;
  }
}

export function describeCondition(
  condition: ChecklistCondition | null,
  fields: ConditionField[],
): { text: string; isBroken: boolean } | null {
  if (!condition) return null;
  const field = fields.find((candidate) => candidate.id === condition.blockId);
  if (!field) return { text: "Pergunta não existe mais", isBroken: true };
  const needsValue = condition.operator === "equals" || condition.operator === "contains";
  if (needsValue && !condition.value) {
    return { text: `Falta o valor de “${field.label}”`, isBroken: true };
  }
  const isOptionMissing =
    needsValue &&
    field.options.length > 0 &&
    !field.options.some(
      (option) => option.toLowerCase() === (condition.value ?? "").toLowerCase(),
    );
  const valueText = needsValue ? ` “${condition.value}”` : "";
  return {
    text: isOptionMissing
      ? `Opção “${condition.value}” não existe mais`
      : `Se “${field.label}” ${OPERATOR_LABELS[condition.operator]}${valueText}`,
    isBroken: isOptionMissing,
  };
}

function dueDateKey(preset: ChecklistDueDate | null): string {
  return preset ? preset.preset : NO_DUE;
}

function toDueDate(key: string, days: number, baseItemId: string | null): ChecklistDueDate | null {
  if (key === "today" || key === "tomorrow" || key === "end_of_week") {
    return { preset: key };
  }
  if (key === "in_days") return { preset: "in_days", days };
  if (key === "after_item" && baseItemId) return { preset: "after_item", itemId: baseItemId, days };
  return null;
}

function readDays(raw: string): number {
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed >= 0 ? Math.min(Math.trunc(parsed), 365) : 0;
}

type ChecklistItemEditorProps = {
  item: ChecklistItemTemplate;
  fields: ConditionField[];
  members: ChecklistMember[];
  hasWorkspace: boolean;
  sections?: FormSection[];
  /** Checklist inteiro, para o prazo "depois de outra tarefa". */
  allItems?: ChecklistItemTemplate[];
  /** Esconde a pergunta da condição (tarefa criada a partir da opção). */
  isConditionLocked?: boolean;
  onChange: (updates: Partial<ChecklistItemTemplate>) => void;
  onRemove: () => void;
  onMove?: (direction: -1 | 1) => void;
};

export function ChecklistItemEditor({
  item,
  fields,
  members,
  hasWorkspace,
  sections,
  allItems = [],
  isConditionLocked = false,
  onChange,
  onRemove,
  onMove,
}: ChecklistItemEditorProps) {
  const [isExpanded, setIsExpanded] = useState(!item.title);
  const conditionSummary = describeCondition(item.condition, fields);
  const dueSummary = describeDueDate(item.dueDate, allItems);
  const conditionField = item.condition
    ? fields.find((field) => field.id === item.condition?.blockId)
    : undefined;
  const dueDays =
    item.dueDate?.preset === "in_days" || item.dueDate?.preset === "after_item"
      ? item.dueDate.days
      : 3;
  const baseCandidates = allItems.filter(
    (candidate) => candidate.id !== item.id && candidate.title.trim(),
  );
  const baseItemId =
    item.dueDate?.preset === "after_item" ? item.dueDate.itemId : (baseCandidates[0]?.id ?? null);
  const isBaseMissing =
    item.dueDate?.preset === "after_item" &&
    !allItems.some((candidate) => candidate.id === baseItemId);
  const responsibleNames = members
    .filter((member) => item.responsibleIds.includes(member.id))
    .map((member) => member.name);

  const setCondition = (updates: Partial<ChecklistCondition>) => {
    const base: ChecklistCondition = item.condition ?? {
      blockId: "",
      operator: "equals",
      value: null,
    };
    onChange({ condition: { ...base, ...updates } });
  };

  const toggleResponsible = (userId: string, shouldAdd: boolean) => {
    const next = shouldAdd
      ? [...item.responsibleIds, userId].slice(0, CHECKLIST_MAX_RESPONSIBLES)
      : item.responsibleIds.filter((responsibleId) => responsibleId !== userId);
    onChange({ responsibleIds: next });
  };

  const needsValue =
    item.condition?.operator === "equals" || item.condition?.operator === "contains";

  return (
    <div className="@container rounded-md border bg-background p-2">
      <div className="flex items-start gap-1.5">
        <Input
          value={item.title}
          maxLength={CHECKLIST_ITEM_TITLE_MAX}
          placeholder="Ex.: Cobrar convite da BM"
          autoFocus={!item.title}
          className="h-8 min-w-0 flex-1 text-sm"
          onChange={(event) => onChange({ title: event.target.value })}
        />
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="size-8 shrink-0"
          aria-label={isExpanded ? "Fechar regras" : "Abrir regras"}
          onClick={() => setIsExpanded((current) => !current)}
        >
          <ChevronDown className={cn("size-4 transition-transform", isExpanded && "rotate-180")} />
        </Button>
        <Button type="button" variant="ghost" size="icon" className="size-8 shrink-0 text-destructive" aria-label="Remover tarefa" onClick={onRemove}>
          <Trash2 className="size-3.5" />
        </Button>
      </div>

      {!isExpanded && (conditionSummary || dueSummary || responsibleNames.length > 0) && (
        <div className="mt-1.5 flex flex-wrap gap-1">
          {conditionSummary && !isConditionLocked && (
            <Badge variant={conditionSummary.isBroken ? "destructive" : "secondary"} className="max-w-full gap-1 font-normal">
              <GitBranch className="size-3 shrink-0" />
              <span className="truncate">{conditionSummary.text}</span>
            </Badge>
          )}
          {dueSummary && (
            <Badge variant="secondary" className="gap-1 font-normal">
              <CalendarClock className="size-3" />
              {dueSummary}
            </Badge>
          )}
          {responsibleNames.length > 0 && (
            <Badge variant="secondary" className="max-w-full gap-1 font-normal">
              <Users className="size-3 shrink-0" />
              <span className="truncate">{responsibleNames.join(", ")}</span>
            </Badge>
          )}
        </div>
      )}

      {isExpanded && (
        <div className="mt-2 grid grid-cols-1 gap-2 @md:grid-cols-2">
          {!isConditionLocked && (
            <div className="space-y-1 @md:col-span-2">
              <span className="text-[11px] font-medium text-muted-foreground">Quando entra</span>
              <div className="flex flex-col gap-1.5 @md:flex-row">
                <Select
                  value={item.condition?.blockId || ALWAYS}
                  onValueChange={(value) =>
                    value === ALWAYS
                      ? onChange({ condition: null })
                      : setCondition({ blockId: value, value: null })
                  }
                >
                  <SelectTrigger className="h-8 w-full text-xs @md:flex-1">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={ALWAYS}>Sempre</SelectItem>
                    {fields.map((field) => (
                      <SelectItem key={field.id} value={field.id}>
                        {field.label}
                      </SelectItem>
                    ))}
                    {item.condition && !conditionField && (
                      <SelectItem value={item.condition.blockId}>Pergunta não existe mais</SelectItem>
                    )}
                  </SelectContent>
                </Select>
                {item.condition && (
                  <Select
                    value={item.condition.operator}
                    onValueChange={(value) =>
                      setCondition({ operator: value as ChecklistConditionOperator })
                    }
                  >
                    <SelectTrigger className="h-8 w-full text-xs @md:w-36">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {(Object.keys(OPERATOR_LABELS) as ChecklistConditionOperator[]).map((operator) => (
                        <SelectItem key={operator} value={operator}>
                          {OPERATOR_LABELS[operator]}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
                {item.condition && needsValue &&
                  (conditionField && conditionField.options.length > 0 ? (
                    <Select
                      value={item.condition.value ?? ""}
                      onValueChange={(value) => setCondition({ value })}
                    >
                      <SelectTrigger className="h-8 w-full text-xs @md:flex-1">
                        <SelectValue placeholder="Escolha a opção" />
                      </SelectTrigger>
                      <SelectContent>
                        {conditionField.options.map((option) => (
                          <SelectItem key={option} value={option}>
                            {option}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  ) : (
                    <Input
                      value={item.condition.value ?? ""}
                      placeholder="Valor"
                      className="h-8 text-xs @md:flex-1"
                      onChange={(event) => setCondition({ value: event.target.value })}
                    />
                  ))}
              </div>
              {conditionSummary?.isBroken && (
                <p className="text-[11px] text-destructive">{conditionSummary.text}: revise a condição.</p>
              )}
            </div>
          )}

          {sections && (
            <div className="space-y-1">
              <span className="text-[11px] font-medium text-muted-foreground">Bloco do checklist</span>
              <Select
                value={item.sectionId ?? GENERAL}
                onValueChange={(value) => onChange({ sectionId: value === GENERAL ? null : value })}
              >
                <SelectTrigger className="h-8 w-full text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={GENERAL}>Geral (topo)</SelectItem>
                  {sections.map((section) => (
                    <SelectItem key={section.id} value={section.id}>
                      {section.title}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          <div className="space-y-1">
            <span className="text-[11px] font-medium text-muted-foreground">Prazo</span>
            <div className="flex gap-1.5">
              <Select
                value={dueDateKey(item.dueDate)}
                onValueChange={(key) => onChange({ dueDate: toDueDate(key, dueDays, baseItemId) })}
              >
                <SelectTrigger className="h-8 w-full text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NO_DUE}>Sem prazo</SelectItem>
                  <SelectItem value="today">Hoje</SelectItem>
                  <SelectItem value="tomorrow">Amanhã</SelectItem>
                  <SelectItem value="in_days">Em N dias</SelectItem>
                  <SelectItem value="end_of_week">Fim da semana</SelectItem>
                  {baseCandidates.length > 0 && (
                    <SelectItem value="after_item">Depois de outra tarefa</SelectItem>
                  )}
                </SelectContent>
              </Select>
              {(item.dueDate?.preset === "in_days" || item.dueDate?.preset === "after_item") && (
                <Input
                  type="number"
                  min={0}
                  max={365}
                  aria-label="Dias"
                  className="h-8 w-20 text-xs"
                  value={dueDays}
                  onChange={(event) => {
                    const days = readDays(event.target.value);
                    onChange({
                      dueDate:
                        item.dueDate?.preset === "after_item"
                          ? { ...item.dueDate, days }
                          : { preset: "in_days", days },
                    });
                  }}
                />
              )}
            </div>
            {item.dueDate?.preset === "after_item" && (
              <>
                <Select
                  value={item.dueDate.itemId}
                  onValueChange={(itemId) => {
                    if (item.dueDate?.preset === "after_item") {
                      onChange({ dueDate: { ...item.dueDate, itemId } });
                    }
                  }}
                >
                  <SelectTrigger className="h-8 w-full text-xs" aria-label="Tarefa de referência">
                    <SelectValue placeholder="Escolha a tarefa" />
                  </SelectTrigger>
                  <SelectContent>
                    {baseCandidates.map((candidate) => (
                      <SelectItem key={candidate.id} value={candidate.id}>
                        {candidate.title}
                      </SelectItem>
                    ))}
                    {isBaseMissing && (
                      <SelectItem value={item.dueDate.itemId}>Tarefa removida</SelectItem>
                    )}
                  </SelectContent>
                </Select>
                <p className="text-[11px] text-muted-foreground">
                  {isBaseMissing
                    ? "A tarefa de referência foi removida: conta a partir do envio."
                    : "Se essa tarefa não entrar no card ou não tiver prazo, conta a partir do envio."}
                </p>
              </>
            )}
          </div>

          <div className="space-y-1">
            <span className="text-[11px] font-medium text-muted-foreground">Responsáveis</span>
            {!hasWorkspace ? (
              <p className="text-[11px] text-muted-foreground">Escolha o quadro no “Gerar tarefas” para listar a equipe.</p>
            ) : (
              <Popover>
                <PopoverTrigger asChild>
                  <Button type="button" variant="outline" className="h-8 w-full justify-start truncate text-xs font-normal">
                    {responsibleNames.length > 0 ? responsibleNames.join(", ") : "Ninguém"}
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-64 p-2" align="start">
                  <div className="max-h-56 space-y-1 overflow-y-auto">
                    {members.length === 0 && (
                      <p className="text-xs text-muted-foreground">O quadro não tem membros.</p>
                    )}
                    {members.map((member) => {
                      const isChecked = item.responsibleIds.includes(member.id);
                      const isBlocked = !isChecked && item.responsibleIds.length >= CHECKLIST_MAX_RESPONSIBLES;
                      return (
                        <label key={member.id} className={cn("flex items-center gap-2 rounded px-1 py-1 text-sm", isBlocked && "opacity-50")}>
                          <Checkbox
                            checked={isChecked}
                            disabled={isBlocked}
                            onCheckedChange={(checked) => toggleResponsible(member.id, checked === true)}
                          />
                          <span className="truncate">{member.name}</span>
                        </label>
                      );
                    })}
                  </div>
                </PopoverContent>
              </Popover>
            )}
          </div>

          {onMove && (
            <div className="flex items-center gap-1 @md:col-span-2">
              <span className="text-[11px] text-muted-foreground">Ordem</span>
              <Button type="button" variant="ghost" size="sm" className="h-7 gap-1 text-xs" onClick={() => onMove(-1)}>
                <ArrowUp className="size-3.5" />
                Subir
              </Button>
              <Button type="button" variant="ghost" size="sm" className="h-7 gap-1 text-xs" onClick={() => onMove(1)}>
                <ArrowDown className="size-3.5" />
                Descer
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
