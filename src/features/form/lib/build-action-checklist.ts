/**
 * Regra pura que decide o checklist do card gerado por uma resposta (spec 0180).
 * Usada no envio (server) e no simulador da tela (client): a mesma função
 * garante que o simulador mostra exatamente o que o envio vai gravar (CA-12).
 */
import dayjs from "dayjs";
import type {
  ChecklistCondition,
  ChecklistDueDate,
  ChecklistItemTemplate,
  DueDatePreset,
} from "@/features/form/lib/generate-actions-config";

export type FormSection = { id: string; title: string };

export type PlannedChecklistItem = {
  templateId: string;
  title: string;
  finishDate: Date | null;
  responsibleIds: string[];
};

export type PlannedChecklistGroup = {
  sectionId: string;
  title: string;
  items: PlannedChecklistItem[];
};

export type ChecklistPlan = {
  ungrouped: PlannedChecklistItem[];
  groups: PlannedChecklistGroup[];
};

export const UNTITLED_SECTION_TITLE = "Seção sem título";

type AnyBlock = {
  id?: unknown;
  blockType?: unknown;
  attributes?: { title?: unknown };
  childblocks?: unknown;
};

function parseBlocks(jsonBlock: unknown): AnyBlock[] {
  if (Array.isArray(jsonBlock)) return jsonBlock as AnyBlock[];
  if (typeof jsonBlock === "string") {
    try {
      const parsed = JSON.parse(jsonBlock);
      return Array.isArray(parsed) ? (parsed as AnyBlock[]) : [];
    } catch {
      return [];
    }
  }
  return [];
}

function collectSections(blocks: AnyBlock[], out: FormSection[]): void {
  for (const block of blocks) {
    if (block?.blockType === "PageBreak" && typeof block.id === "string") {
      const title =
        typeof block.attributes?.title === "string"
          ? block.attributes.title.trim()
          : "";
      out.push({ id: block.id, title: title || UNTITLED_SECTION_TITLE });
    }
    if (Array.isArray(block?.childblocks)) {
      collectSections(block.childblocks as AnyBlock[], out);
    }
  }
}

/** Separadores de página (seções) do form, na ordem em que aparecem. */
export function listFormSections(jsonBlock: unknown): FormSection[] {
  const sections: FormSection[] = [];
  collectSections(parseBlocks(jsonBlock), sections);
  return sections;
}

/** Nome de cada opção pelo id, para Checkbox gravado só com ids (sem `meta.labels`). */
export type OptionLabelsByBlock = Map<string, Map<string, string>>;

type AnswerEntry = { value?: unknown; meta?: { labels?: unknown } };

/**
 * Opções escolhidas e texto da resposta. O Checkbox grava os ids das opções em
 * `value` e os nomes em `meta.labels`; a condição compara pelo nome.
 */
export function readAnswer(
  entry: unknown,
  optionLabels: Map<string, string> | undefined,
): { text: string; selected: string[] } {
  if (typeof entry === "string") {
    const text = entry.trim();
    return { text, selected: text ? text.split(",").map((part) => part.trim()) : [] };
  }
  if (!entry || typeof entry !== "object") return { text: "", selected: [] };
  const answer = entry as AnswerEntry;
  const labels = answer.meta?.labels;
  if (Array.isArray(labels)) {
    const selected = labels.filter((label): label is string => typeof label === "string");
    return { text: selected.join(", "), selected };
  }
  const value = typeof answer.value === "string" ? answer.value.trim() : "";
  const parts = value ? value.split(",").map((part) => part.trim()) : [];
  if (optionLabels && parts.length > 0 && parts.every((part) => optionLabels.has(part))) {
    const selected = parts.map((part) => optionLabels.get(part) as string);
    return { text: selected.join(", "), selected };
  }
  return { text: value, selected: parts };
}

function normalizeText(text: string): string {
  return text.trim().toLocaleLowerCase("pt-BR");
}

/** `contains` casa com uma opção marcada (Checkbox, Radio múltiplo) ou com parte do texto. */
export function evaluateChecklistCondition(
  condition: ChecklistCondition | null,
  response: Record<string, unknown>,
  optionLabelsByBlock?: OptionLabelsByBlock,
): boolean {
  if (!condition) return true;
  const { text: answer, selected } = readAnswer(
    response[condition.blockId],
    optionLabelsByBlock?.get(condition.blockId),
  );
  switch (condition.operator) {
    case "filled":
      return answer.length > 0;
    case "empty":
      return answer.length === 0;
    case "equals":
      return !!answer && normalizeText(answer) === normalizeText(condition.value ?? "");
    case "contains": {
      if (!answer) return false;
      const expected = normalizeText(condition.value ?? "");
      if (!expected) return false;
      return (
        selected.map(normalizeText).includes(expected) ||
        normalizeText(answer).includes(expected)
      );
    }
    default:
      return false;
  }
}

export function resolveDueDatePreset(
  preset: DueDatePreset | null,
  now: dayjs.Dayjs,
): Date | null {
  if (!preset) return null;
  switch (preset.preset) {
    case "today":
      return now.endOf("day").toDate();
    case "tomorrow":
      return now.add(1, "day").endOf("day").toDate();
    case "in_days":
      return now.add(preset.days, "day").endOf("day").toDate();
    case "end_of_week":
      return now.endOf("week").toDate();
    default:
      return null;
  }
}

/**
 * Prazo de cada item que entrou. "Depois de outra tarefa" soma os dias ao prazo
 * dela; se ela não entrou, não tem prazo ou a cadeia volta nela mesma, conta do envio.
 */
function resolveChecklistDueDates(
  items: ChecklistItemTemplate[],
  now: dayjs.Dayjs,
): Map<string, Date | null> {
  const dueByTemplate = new Map(items.map((item) => [item.id, item.dueDate]));
  const resolved = new Map<string, Date | null>();

  const resolveOne = (itemId: string, visiting: Set<string>): Date | null => {
    if (resolved.has(itemId)) return resolved.get(itemId) ?? null;
    const dueDate: ChecklistDueDate | null | undefined = dueByTemplate.get(itemId);
    if (!dueDate) return null;
    if (dueDate.preset !== "after_item") return resolveDueDatePreset(dueDate, now);
    visiting.add(itemId);
    const hasBase = dueByTemplate.has(dueDate.itemId) && !visiting.has(dueDate.itemId);
    const baseDate = hasBase ? resolveOne(dueDate.itemId, visiting) : null;
    const base = baseDate ? dayjs(baseDate) : now;
    return base.add(dueDate.days, "day").endOf("day").toDate();
  };

  for (const item of items) resolved.set(item.id, resolveOne(item.id, new Set()));
  return resolved;
}

/**
 * Itens que passam na condição, gerais no topo e blocos por seção na ordem do
 * form. Item de seção que não existe mais vira geral (CA-11); seção sem item
 * não gera bloco (CB-9).
 */
export function buildChecklistPlan(input: {
  checklist: ChecklistItemTemplate[];
  jsonBlock: unknown;
  response: Record<string, unknown>;
  now: dayjs.Dayjs;
}): ChecklistPlan {
  const sections = listFormSections(input.jsonBlock);
  const optionLabelsByBlock = listCheckboxOptionLabels(input.jsonBlock);
  const sectionIds = new Set(sections.map((section) => section.id));
  const itemsBySection = new Map<string, PlannedChecklistItem[]>();
  const ungrouped: PlannedChecklistItem[] = [];
  const includedItems = input.checklist.filter(
    (item) =>
      item.title.trim() &&
      evaluateChecklistCondition(item.condition, input.response, optionLabelsByBlock),
  );
  const finishDates = resolveChecklistDueDates(includedItems, input.now);

  for (const item of includedItems) {
    const planned: PlannedChecklistItem = {
      templateId: item.id,
      title: item.title,
      finishDate: finishDates.get(item.id) ?? null,
      responsibleIds: item.responsibleIds,
    };
    if (item.sectionId && sectionIds.has(item.sectionId)) {
      const sectionItems = itemsBySection.get(item.sectionId) ?? [];
      sectionItems.push(planned);
      itemsBySection.set(item.sectionId, sectionItems);
    } else {
      ungrouped.push(planned);
    }
  }

  const groups = sections
    .filter((section) => itemsBySection.has(section.id))
    .map((section) => ({
      sectionId: section.id,
      title: section.title,
      items: itemsBySection.get(section.id) ?? [],
    }));

  return { ungrouped, groups };
}

export const OPTION_BLOCK_TYPES = new Set(["RadioSelect", "Dropdown", "Checkbox"]);

/** Texto gravado na resposta por cada opção: Radio usa `value`, Dropdown e Checkbox usam `label`. */
export function readOptionLabels(blockType: unknown, attributes: unknown): string[] {
  if (!OPTION_BLOCK_TYPES.has(String(blockType))) return [];
  const options = (attributes as { options?: unknown } | null)?.options;
  if (!Array.isArray(options)) return [];
  const key = blockType === "RadioSelect" ? "value" : "label";
  return options
    .map((option) =>
      option && typeof option === "object"
        ? (option as Record<string, unknown>)[key]
        : null,
    )
    .filter((label): label is string => typeof label === "string" && !!label.trim());
}

export type ConditionField = {
  id: string;
  label: string;
  blockType: string;
  options: string[];
};

type FieldBlock = AnyBlock & { attributes?: { label?: unknown; options?: unknown } };

const NON_CONDITION_TYPES = new Set([
  "RowLayout",
  "Heading",
  "Paragraph",
  "ParagraphWithTitle",
  "ImageDisplay",
  "PageBreak",
  "QrCodeMulti",
  "AutoNumber",
]);

function collectConditionFields(blocks: FieldBlock[], out: ConditionField[]): void {
  for (const block of blocks) {
    const blockType = typeof block?.blockType === "string" ? block.blockType : "";
    if (typeof block?.id === "string" && blockType && !NON_CONDITION_TYPES.has(blockType)) {
      const label =
        typeof block.attributes?.label === "string" && block.attributes.label.trim()
          ? block.attributes.label.trim()
          : blockType;
      out.push({
        id: block.id,
        label,
        blockType,
        options: readOptionLabels(blockType, block.attributes),
      });
    }
    if (Array.isArray(block?.childblocks)) {
      collectConditionFields(block.childblocks as FieldBlock[], out);
    }
  }
}

/** Perguntas que podem condicionar um item, com as opções quando houver. */
export function listConditionFields(jsonBlock: unknown): ConditionField[] {
  const fields: ConditionField[] = [];
  collectConditionFields(parseBlocks(jsonBlock) as FieldBlock[], fields);
  return fields;
}

function collectCheckboxOptions(blocks: AnyBlock[], out: OptionLabelsByBlock): void {
  for (const block of blocks) {
    const options = (block?.attributes as { options?: unknown } | undefined)?.options;
    if (block?.blockType === "Checkbox" && typeof block.id === "string" && Array.isArray(options)) {
      const labelsById = new Map<string, string>();
      for (const option of options) {
        const { id, label } = (option ?? {}) as { id?: unknown; label?: unknown };
        if (typeof id === "string" && typeof label === "string") labelsById.set(id, label);
      }
      out.set(block.id, labelsById);
    }
    if (Array.isArray(block?.childblocks)) {
      collectCheckboxOptions(block.childblocks as AnyBlock[], out);
    }
  }
}

/** Mapa id → nome das opções de cada Checkbox do form. */
export function listCheckboxOptionLabels(jsonBlock: unknown): OptionLabelsByBlock {
  const out: OptionLabelsByBlock = new Map();
  collectCheckboxOptions(parseBlocks(jsonBlock), out);
  return out;
}
