import { randomUUID } from "crypto";
import type { FormBlockInstance } from "@/features/form/types";

// Edição de campos sobre o JSON de blocos do formulário (spec 0170). Funções puras: recebem os blocos e devolvem os
// blocos novos, sem tocar o banco. O id do bloco nunca muda, para as respostas antigas continuarem ligadas à pergunta.

export function parseFormBlocks(jsonBlock: string): FormBlockInstance[] {
  try {
    const parsed: unknown = JSON.parse(jsonBlock);
    return Array.isArray(parsed) ? (parsed as FormBlockInstance[]) : [];
  } catch {
    return [];
  }
}

interface FieldLocation {
  block: FormBlockInstance;
  /** Índice do bloco do topo que contém o campo (o grupo, ou o próprio campo se estiver solto). */
  topIndex: number;
  parent: FormBlockInstance | null;
}

function locateField(blocks: FormBlockInstance[], fieldId: string): FieldLocation | null {
  for (const [topIndex, topBlock] of blocks.entries()) {
    if (topBlock.id === fieldId) return { block: topBlock, topIndex, parent: null };
    const child = topBlock.childblocks?.find((candidate) => candidate.id === fieldId);
    if (child) return { block: child, topIndex, parent: topBlock };
  }
  return null;
}

function requireField(blocks: FormBlockInstance[], fieldId: string): FieldLocation {
  const location = locateField(blocks, fieldId);
  if (!location || location.block.blockType === "RowLayout") throw new Error(`Campo ${fieldId} não encontrado neste formulário. Use os fieldId de forms_get_form.`);
  if (blocks[location.topIndex].isLocked) throw new Error("Este campo fica no cabeçalho travado do formulário: edite pelo forms_update_form ou pelo editor.");
  return location;
}

const cloneBlocks = (blocks: FormBlockInstance[]): FormBlockInstance[] => structuredClone(blocks);

export interface FieldPatch {
  label?: string;
  required?: boolean;
  placeholder?: string;
  helperText?: string;
  options?: string[];
}

const OPTION_BLOCK_TYPES = new Set(["Dropdown", "Checkbox", "RadioSelect"]);
const PLACEHOLDER_KEY: Record<string, string> = { TextField: "placeHolder", TextArea: "placeHolder", MaskedField: "placeHolder", Dropdown: "placeholder" };

type LabeledOption = { id?: string; label?: string };
type ValuedOption = { value?: string; tagId?: string | null };

/** Fila de opções atuais por texto: textos repetidos reaproveitam cada opção uma vez só, na ordem. */
function queueOptionsByText<Option>(options: Option[], textOf: (option: Option) => string | undefined) {
  const queues = new Map<string, Option[]>();
  for (const option of options) {
    const text = textOf(option)?.trim();
    if (!text) continue;
    queues.set(text, [...(queues.get(text) ?? []), option]);
  }
  return (text: string) => queues.get(text)?.shift();
}

/** Opções novas mantendo o id (e a etiqueta, na escolha única) das que não mudaram de texto. */
function rebuildOptions(blockType: string, current: unknown, labels: string[]): unknown[] {
  const cleanLabels = labels.map((label) => label.trim()).filter(Boolean);
  if (cleanLabels.length === 0) throw new Error("Mande ao menos uma opção.");
  const currentOptions = Array.isArray(current) ? current : [];
  if (blockType === "RadioSelect") {
    const takeByValue = queueOptionsByText(currentOptions as ValuedOption[], (option) => option.value);
    return cleanLabels.map((value) => ({ value, tagId: takeByValue(value)?.tagId ?? null }));
  }
  // Respostas de caixa de seleção guardam o id da opção: rótulo repetido não pode herdar o mesmo id duas vezes.
  const takeByLabel = queueOptionsByText(currentOptions as LabeledOption[], (option) => option.label);
  return cleanLabels.map((label) => ({ id: takeByLabel(label)?.id ?? randomUUID(), label }));
}

export function updateFieldInBlocks(blocks: FormBlockInstance[], fieldId: string, patch: FieldPatch): FormBlockInstance[] {
  const next = cloneBlocks(blocks);
  const { block } = requireField(next, fieldId);
  const attributes: Record<string, unknown> = { ...(block.attributes ?? {}) };

  if (patch.label !== undefined) attributes.label = patch.label;
  if (patch.required !== undefined) attributes.required = patch.required;
  if (patch.helperText !== undefined) attributes.helperText = patch.helperText;
  if (patch.placeholder !== undefined) {
    const placeholderKey = PLACEHOLDER_KEY[block.blockType];
    if (!placeholderKey) throw new Error(`Campos do tipo ${block.blockType} não têm placeholder.`);
    attributes[placeholderKey] = patch.placeholder;
  }
  if (patch.options !== undefined) {
    if (!OPTION_BLOCK_TYPES.has(block.blockType)) throw new Error(`Campos do tipo ${block.blockType} não têm opções.`);
    attributes.options = rebuildOptions(block.blockType, attributes.options, patch.options);
  }

  block.attributes = attributes;
  return next;
}

/** Move o campo (com o grupo dele) para logo depois de `afterFieldId`, ou para o começo, depois do cabeçalho travado. */
export function moveFieldInBlocks(blocks: FormBlockInstance[], fieldId: string, afterFieldId: string | null): FormBlockInstance[] {
  const next = cloneBlocks(blocks);
  const { topIndex } = requireField(next, fieldId);
  const [moving] = next.splice(topIndex, 1);

  let insertAt: number;
  if (afterFieldId === null) {
    insertAt = next.findIndex((block) => !block.isLocked);
    if (insertAt === -1) insertAt = next.length;
  } else {
    const anchor = locateField(next, afterFieldId);
    if (!anchor) {
      if (moving.id === afterFieldId || moving.childblocks?.some((child) => child.id === afterFieldId)) {
        throw new Error("O campo de referência está no mesmo grupo do campo que você quer mover.");
      }
      throw new Error(`Campo ${afterFieldId} não encontrado neste formulário.`);
    }
    insertAt = anchor.topIndex + 1;
  }

  next.splice(insertAt, 0, moving);
  return next;
}

/** Tira o campo; o grupo que fica vazio sai junto. */
export function removeFieldFromBlocks(blocks: FormBlockInstance[], fieldId: string): FormBlockInstance[] {
  const next = cloneBlocks(blocks);
  const { topIndex, parent } = requireField(next, fieldId);
  if (!parent) {
    next.splice(topIndex, 1);
    return next;
  }
  parent.childblocks = (parent.childblocks ?? []).filter((child) => child.id !== fieldId);
  if (parent.childblocks.length === 0) next.splice(topIndex, 1);
  return next;
}

/** Quantos campos dividem o grupo com este (mover leva todos juntos). */
export function countGroupSiblings(blocks: FormBlockInstance[], fieldId: string): number {
  const location = locateField(blocks, fieldId);
  return location?.parent ? (location.parent.childblocks?.length ?? 1) - 1 : 0;
}

/** Atualiza o título do cabeçalho travado (Heading do primeiro grupo travado), se houver. */
export function setHeaderTitle(blocks: FormBlockInstance[], title: string): FormBlockInstance[] {
  const next = cloneBlocks(blocks);
  const heading = next.find((block) => block.isLocked)?.childblocks?.find((child) => child.blockType === "Heading");
  if (heading) heading.attributes = { ...(heading.attributes ?? {}), label: title };
  return next;
}
