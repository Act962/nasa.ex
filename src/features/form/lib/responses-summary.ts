// Resumo por pergunta do painel de respostas (spec 0176). Puro: recebe os
// blocos do formulário e as respostas já lidas, devolve só os totais.

import type { ParsedResponse, RecordBlock } from "@/features/form-records/lib/response-values";

const CHOICE_BLOCK_TYPES = new Set(["RadioSelect", "Dropdown", "Checkbox", "StarRating"]);
const NON_QUESTION_BLOCK_TYPES = new Set([
  "Heading",
  "Paragraph",
  "ParagraphWithTitle",
  "PageBreak",
  "RowLayout",
  "ImageDisplay",
]);

export const OTHER_ANSWERS_LABEL = "Outras respostas";

export interface ChoiceOptionCount {
  label: string;
  count: number;
}

export interface QuestionSummary {
  blockId: string;
  label: string;
  kind: "choice" | "free";
  answeredCount: number;
  /** Só em `choice`: uma linha por opção do formulário, mais "Outras respostas" se houver. */
  options?: ChoiceOptionCount[];
}

interface ChoiceOption {
  key: string;
  label: string;
}

function readString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function questionLabel(block: RecordBlock): string {
  const label = readString(block.attributes?.label).trim();
  return label || "Pergunta sem título";
}

/** Opções da pergunta: `key` é o que aparece na resposta, `label` é o que a tela mostra. */
function choiceOptionsOf(block: RecordBlock): ChoiceOption[] {
  const attributes = block.attributes ?? {};
  if (block.blockType === "StarRating") {
    const maxStars = typeof attributes.maxStars === "number" && attributes.maxStars > 0 ? attributes.maxStars : 5;
    return Array.from({ length: maxStars }, (_, index) => {
      const stars = String(index + 1);
      return { key: stars, label: `${stars} ${index === 0 ? "estrela" : "estrelas"}` };
    });
  }
  const rawOptions = Array.isArray(attributes.options) ? attributes.options : [];
  return rawOptions.flatMap((rawOption): ChoiceOption[] => {
    if (!rawOption || typeof rawOption !== "object") return [];
    const option = rawOption as Record<string, unknown>;
    if (block.blockType === "RadioSelect") {
      const value = readString(option.value);
      return value ? [{ key: value, label: value }] : [];
    }
    // Checkbox grava os ids; Dropdown grava o rótulo. Os dois casam pelo id ou pelo rótulo.
    const label = readString(option.label);
    const id = readString(option.id);
    return label ? [{ key: block.blockType === "Checkbox" ? id || label : label, label }] : [];
  });
}

/** Valores marcados numa resposta, no mesmo formato de `ChoiceOption.key`. */
function selectedKeysOf(block: RecordBlock, entry: ParsedResponse[string]): string[] {
  const meta = entry.meta ?? {};
  if (block.blockType === "Checkbox") {
    if (Array.isArray(meta.ids)) return meta.ids.filter((id): id is string => typeof id === "string" && id.length > 0);
    return entry.value.split(",").map((part) => part.trim()).filter(Boolean);
  }
  if (block.blockType === "RadioSelect" && Array.isArray(meta.selected)) {
    return meta.selected.filter((value): value is string => typeof value === "string" && value.length > 0);
  }
  const value = entry.value.trim();
  return value ? [value] : [];
}

export function isSummarizableQuestion(block: RecordBlock): boolean {
  return !NON_QUESTION_BLOCK_TYPES.has(block.blockType);
}

export function createQuestionSummaries(blocks: RecordBlock[]) {
  const questions = blocks.filter(isSummarizableQuestion);
  const state = questions.map((block) => {
    const isChoice = CHOICE_BLOCK_TYPES.has(block.blockType);
    const options = isChoice ? choiceOptionsOf(block) : [];
    return {
      block,
      isChoice,
      options,
      optionIndexByKey: new Map(options.map((option, index) => [option.key, index])),
      optionCounts: options.map(() => 0),
      otherCount: 0,
      answeredCount: 0,
    };
  });

  return {
    add(response: ParsedResponse) {
      for (const question of state) {
        const entry = response[question.block.id];
        if (!entry || !entry.value.trim()) continue;
        question.answeredCount += 1;
        if (!question.isChoice) continue;
        for (const key of new Set(selectedKeysOf(question.block, entry))) {
          const optionIndex = question.optionIndexByKey.get(key);
          if (optionIndex === undefined) question.otherCount += 1;
          else question.optionCounts[optionIndex] += 1;
        }
      }
    },
    result(): QuestionSummary[] {
      return state.map((question) => {
        const summary: QuestionSummary = {
          blockId: question.block.id,
          label: questionLabel(question.block),
          kind: question.isChoice ? "choice" : "free",
          answeredCount: question.answeredCount,
        };
        if (question.isChoice) {
          summary.options = question.options.map((option, index) => ({
            label: option.label,
            count: question.optionCounts[index],
          }));
          if (question.otherCount > 0) {
            summary.options.push({ label: OTHER_ANSWERS_LABEL, count: question.otherCount });
          }
        }
        return summary;
      });
    },
  };
}

export interface ResponsesDashboardLayout {
  order: string[];
  hidden: string[];
}

/** Lê a configuração salva tolerando formato velho ou quebrado (CB-5). */
export function parseDashboardLayout(raw: unknown): ResponsesDashboardLayout {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { order: [], hidden: [] };
  const layout = raw as Record<string, unknown>;
  const toIds = (value: unknown) =>
    Array.isArray(value) ? value.filter((id): id is string => typeof id === "string") : [];
  return { order: toIds(layout.order), hidden: toIds(layout.hidden) };
}

/** Ordem salva primeiro; perguntas novas no fim; ids que sumiram do formulário são ignorados. */
export function applyDashboardOrder<T extends { blockId: string }>(questions: T[], order: string[]): T[] {
  const positionById = new Map(order.map((blockId, index) => [blockId, index]));
  return [...questions].sort((first, second) => {
    const firstPosition = positionById.get(first.blockId) ?? Number.MAX_SAFE_INTEGER;
    const secondPosition = positionById.get(second.blockId) ?? Number.MAX_SAFE_INTEGER;
    return firstPosition - secondPosition;
  });
}
