/**
 * Config de "gerar Actions a partir do formulário", persistida como JSON tipado
 * em `FormSettings.generateActionsConfig`. Espelha o padrão dos outros campos
 * JSON das settings (`nextButtonAction`, `progressMascots`): tipo forte em TS +
 * `Json` no banco + normalizador defensivo lido do `Prisma.JsonValue`.
 *
 * v1: 1 template → 1 action por envio (objeto único `template`). A união
 * discriminada de preset/token deixa espaço p/ evoluir (multi-template,
 * `from_field` no vencimento) sem quebrar dados existentes.
 */

/** Token do título: campo do form (resolvido pelo id do bloco) ou texto literal. */
export type TitleToken =
  | { type: "field"; blockId: string }
  | { type: "literal"; text: string };

/** Preset relativo ao horário do envio p/ o vencimento (dueDate) da action. */
export type DueDatePreset =
  | { preset: "today" }
  | { preset: "tomorrow" }
  | { preset: "in_days"; days: number }
  | { preset: "end_of_week" };

/**
 * Prazo de um item do checklist: os presets do card ou "N dias depois de outra
 * tarefa" (spec 0180, fase 3). Se a outra tarefa não entrar no card ou não tiver
 * prazo, conta a partir do envio.
 */
export type ChecklistDueDate =
  | DueDatePreset
  | { preset: "after_item"; itemId: string; days: number };

export type ChecklistConditionOperator =
  | "equals"
  | "contains"
  | "filled"
  | "empty";

/** Condição de um item do checklist sobre uma pergunta do form (spec 0180, RF-2). */
export type ChecklistCondition = {
  blockId: string;
  operator: ChecklistConditionOperator;
  /** Obrigatório em `equals`/`contains`; ignorado nos demais. */
  value: string | null;
};

/** Item do checklist modelo do card gerado (spec 0180, RF-1 e RF-8). */
export type ChecklistItemTemplate = {
  id: string;
  title: string;
  /** Id do bloco PageBreak (seção); null = item geral. */
  sectionId: string | null;
  condition: ChecklistCondition | null;
  dueDate: ChecklistDueDate | null;
  responsibleIds: string[];
};

export const CHECKLIST_MAX_ITEMS = 50;
export const CHECKLIST_ITEM_TITLE_MAX = 200;
export const CHECKLIST_MAX_RESPONSIBLES = 5;
export const DESCRIPTION_MAX_FIELDS = 30;

/** Campo que parece senha nunca vai para o card (spec 0180, fase 2). */
const SECRET_LABEL = /senha|password|pass\b|token|chave de acesso/i;

export function isSecretFieldLabel(label: string): boolean {
  return SECRET_LABEL.test(label);
}

export type ActionTemplate = {
  title: TitleToken[];
  /** null → 1º workspace conectado ao tracking do form. */
  workspaceId: string | null;
  /** null → 1ª coluna do workspace resolvido. */
  columnId: string | null;
  /** Campo ImageUpload usado como capa; `index` escolhe a imagem (0 = single). */
  coverImage: { blockId: string; index: number } | null;
  dueDate: DueDatePreset | null;
  /**
   * Formulários extras que entram na pauta da action gerada, além do próprio
   * form gerador (que sempre ocupa a posição 0). É o que faz uma O.S. de
   * oficina nascer já com seus checklists. Ver spec 0002, decisão D-2.
   */
  attachFormIds: string[];
  checklist: ChecklistItemTemplate[];
  /** Perguntas cujas respostas vão para a descrição do card, na ordem escolhida. */
  descriptionFieldIds: string[];
};

export type GenerateActionsConfig = {
  enabled: boolean;
  template: ActionTemplate | null;
};

export const EMPTY_ACTION_TEMPLATE: ActionTemplate = {
  title: [],
  workspaceId: null,
  columnId: null,
  coverImage: null,
  dueDate: null,
  attachFormIds: [],
  checklist: [],
  descriptionFieldIds: [],
};

/** Teto defensivo pra uma config absurda não virar uma pauta gigante. */
const MAX_ATTACHED_FORMS = 20;

export const DISABLED_GENERATE_ACTIONS_CONFIG: GenerateActionsConfig = {
  enabled: false,
  template: null,
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function normalizeTitle(raw: unknown): TitleToken[] {
  if (!Array.isArray(raw)) return [];
  const tokens: TitleToken[] = [];
  for (const item of raw) {
    if (!isRecord(item)) continue;
    if (item.type === "field" && typeof item.blockId === "string") {
      tokens.push({ type: "field", blockId: item.blockId });
    } else if (item.type === "literal" && typeof item.text === "string") {
      tokens.push({ type: "literal", text: item.text });
    }
  }
  return tokens;
}

function normalizeDueDate(raw: unknown): DueDatePreset | null {
  if (!isRecord(raw)) return null;
  switch (raw.preset) {
    case "today":
      return { preset: "today" };
    case "tomorrow":
      return { preset: "tomorrow" };
    case "end_of_week":
      return { preset: "end_of_week" };
    case "in_days": {
      const days = normalizeDays(raw.days);
      return days === null ? null : { preset: "in_days", days };
    }
    default:
      return null;
  }
}

function normalizeDays(raw: unknown): number | null {
  const days = typeof raw === "number" ? Math.trunc(raw) : NaN;
  if (!Number.isFinite(days) || days < 0) return null;
  return Math.min(days, 365);
}

function normalizeChecklistDueDate(raw: unknown): ChecklistDueDate | null {
  if (isRecord(raw) && raw.preset === "after_item") {
    const days = normalizeDays(raw.days);
    if (typeof raw.itemId !== "string" || !raw.itemId || days === null) return null;
    return { preset: "after_item", itemId: raw.itemId, days };
  }
  return normalizeDueDate(raw);
}

function normalizeStringIds(raw: unknown, max: number): string[] {
  if (!Array.isArray(raw)) return [];
  const uniqueIds = new Set<string>();
  for (const item of raw) {
    if (typeof item === "string" && item.trim()) uniqueIds.add(item);
  }
  return [...uniqueIds].slice(0, max);
}

function normalizeCoverImage(
  raw: unknown,
): { blockId: string; index: number } | null {
  if (!isRecord(raw) || typeof raw.blockId !== "string") return null;
  const index = typeof raw.index === "number" ? Math.trunc(raw.index) : 0;
  return { blockId: raw.blockId, index: index >= 0 ? index : 0 };
}

function normalizeAttachFormIds(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const uniqueIds = new Set<string>();
  for (const item of raw) {
    if (typeof item === "string" && item.trim()) uniqueIds.add(item);
  }
  return [...uniqueIds].slice(0, MAX_ATTACHED_FORMS);
}

const CONDITION_OPERATORS = new Set<ChecklistConditionOperator>([
  "equals",
  "contains",
  "filled",
  "empty",
]);

function normalizeCondition(raw: unknown): ChecklistCondition | null | "invalid" {
  if (raw == null) return null;
  if (!isRecord(raw) || typeof raw.blockId !== "string" || !raw.blockId) {
    return "invalid";
  }
  const operator = raw.operator as ChecklistConditionOperator;
  if (!CONDITION_OPERATORS.has(operator)) return "invalid";
  const needsValue = operator === "equals" || operator === "contains";
  const value = typeof raw.value === "string" ? raw.value.trim() : "";
  // Sem valor o item é mantido e nunca casa: a tela avisa, e a pessoa não perde
  // o que digitou ao salvar no meio da edição.
  return { blockId: raw.blockId, operator, value: needsValue ? value : null };
}

function normalizeResponsibleIds(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const uniqueIds = new Set<string>();
  for (const item of raw) {
    if (typeof item === "string" && item.trim()) uniqueIds.add(item);
  }
  return [...uniqueIds].slice(0, CHECKLIST_MAX_RESPONSIBLES);
}

/**
 * Descarta item com condição sem pergunta/operador válido (spec 0180, RF-7).
 * Item sem título só sai com `dropUntitled` (ao salvar): na tela ele é o
 * rascunho que a pessoa acabou de adicionar.
 */
export function normalizeChecklist(
  raw: unknown,
  options: { dropUntitled?: boolean } = {},
): ChecklistItemTemplate[] {
  if (!Array.isArray(raw)) return [];
  const items: ChecklistItemTemplate[] = [];
  const seenIds = new Set<string>();
  for (const entry of raw) {
    if (!isRecord(entry)) continue;
    const title =
      typeof entry.title === "string"
        ? entry.title.trim().slice(0, CHECKLIST_ITEM_TITLE_MAX)
        : "";
    if (!title && options.dropUntitled) continue;
    const condition = normalizeCondition(entry.condition);
    if (condition === "invalid") continue;
    const rawId = typeof entry.id === "string" && entry.id ? entry.id : null;
    const id = rawId && !seenIds.has(rawId) ? rawId : `item-${items.length}-${title.length}`;
    seenIds.add(id);
    items.push({
      id,
      title,
      sectionId:
        typeof entry.sectionId === "string" && entry.sectionId
          ? entry.sectionId
          : null,
      condition,
      dueDate: normalizeChecklistDueDate(entry.dueDate),
      responsibleIds: normalizeResponsibleIds(entry.responsibleIds),
    });
    if (items.length >= CHECKLIST_MAX_ITEMS) break;
  }
  return items;
}

function normalizeTemplate(raw: unknown): ActionTemplate | null {
  if (!isRecord(raw)) return null;
  return {
    title: normalizeTitle(raw.title),
    workspaceId: typeof raw.workspaceId === "string" ? raw.workspaceId : null,
    columnId: typeof raw.columnId === "string" ? raw.columnId : null,
    coverImage: normalizeCoverImage(raw.coverImage),
    dueDate: normalizeDueDate(raw.dueDate),
    attachFormIds: normalizeAttachFormIds(raw.attachFormIds),
    checklist: normalizeChecklist(raw.checklist),
    descriptionFieldIds: normalizeStringIds(raw.descriptionFieldIds, DESCRIPTION_MAX_FIELDS),
  };
}

/**
 * Lê o `Prisma.JsonValue` (ou qualquer coisa) e devolve um `GenerateActionsConfig`
 * sempre válido. Ausente/malformado → config desabilitada.
 */
export function resolveGenerateActionsConfig(
  raw: unknown,
): GenerateActionsConfig {
  if (!isRecord(raw)) return DISABLED_GENERATE_ACTIONS_CONFIG;
  return {
    enabled: raw.enabled === true,
    template: normalizeTemplate(raw.template),
  };
}
