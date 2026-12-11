/**
 * Regra pura que decide o checklist do card gerado por uma resposta (spec 0180).
 * Usada no envio (server) e no simulador da tela (client): a mesma função
 * garante que o simulador mostra exatamente o que o envio vai gravar (CA-12).
 */
import dayjs from "dayjs";
import type {
  ChecklistCondition,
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

/** Lê o valor gravado de uma resposta (string ou `{ value }`). */
function readAnswer(entry: unknown): string {
  if (typeof entry === "string") return entry.trim();
  if (entry && typeof entry === "object") {
    const value = (entry as { value?: unknown }).value;
    if (typeof value === "string") return value.trim();
  }
  return "";
}

function normalizeText(text: string): string {
  return text.trim().toLocaleLowerCase("pt-BR");
}

/**
 * Checkbox grava "A,B" e Radio múltiplo "A, B": a resposta é dividida por
 * vírgula para o `contains` casar com uma opção marcada.
 */
export function evaluateChecklistCondition(
  condition: ChecklistCondition | null,
  response: Record<string, unknown>,
): boolean {
  if (!condition) return true;
  const answer = readAnswer(response[condition.blockId]);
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
      const selectedOptions = answer.split(",").map(normalizeText);
      return (
        selectedOptions.includes(expected) ||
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
  const sectionIds = new Set(sections.map((section) => section.id));
  const itemsBySection = new Map<string, PlannedChecklistItem[]>();
  const ungrouped: PlannedChecklistItem[] = [];

  for (const item of input.checklist) {
    if (!evaluateChecklistCondition(item.condition, input.response)) continue;
    const planned: PlannedChecklistItem = {
      templateId: item.id,
      title: item.title,
      finishDate: resolveDueDatePreset(item.dueDate, input.now),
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
