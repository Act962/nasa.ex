import "server-only";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { Prisma } from "@/generated/prisma/client";
import prisma from "@/lib/prisma";
import { listConditionFields, listFormSections } from "@/features/form/lib/build-action-checklist";
import { listSummaryFields } from "@/features/form/lib/build-response-summary";
import {
  CHECKLIST_ITEM_TITLE_MAX,
  CHECKLIST_MAX_ITEMS,
  CHECKLIST_MAX_RESPONSIBLES,
  DESCRIPTION_MAX_FIELDS,
  EMPTY_ACTION_TEMPLATE,
  resolveGenerateActionsConfig,
  type ActionTemplate,
  type ChecklistDueDate,
  type ChecklistItemTemplate,
  type DueDatePreset,
  type GenerateActionsConfig,
  type TitleToken,
} from "@/features/form/lib/generate-actions-config";
import { listFillableFields } from "@/features/form/lib/list-fillable-fields";
import type { ExternalAiCaller } from "../access-tokens";
import type { createScopedToolRunner } from "./tool-runner";

// "Gerar tarefas" do formulário pelo MCP (spec 0180, fase 2): a IA monta o card e o checklist que cada resposta cria.

type LoadedForm = { id: string; name: string; organizationId: string; jsonBlock: string };

export type TaskTemplateToolDeps = {
  run: ReturnType<typeof createScopedToolRunner>;
  loadForm: (caller: ExternalAiCaller, formId: string, action: "view" | "edit") => Promise<LoadedForm>;
  logEdit: (caller: ExternalAiCaller, organizationId: string, form: { id: string; name: string }, label: string) => Promise<void>;
  reloadEditorNote: string;
};

const NO_FUNNEL = "O formulário não está ligado a um funil. Ligue com forms_update_form(trackingId) antes: o card só nasce num quadro ligado ao funil do formulário.";

const dueDateInput = z
  .object({
    preset: z.enum(["today", "tomorrow", "in_days", "end_of_week", "after_item"]),
    days: z.number().int().min(0).max(365).optional().describe("Em in_days e after_item"),
    itemId: z.string().optional().describe("Em after_item: id de outra tarefa desta lista"),
  })
  .describe("Prazo. after_item = N dias depois do prazo de outra tarefa (só no checklist); se ela não entrar no card, conta do envio.");

const conditionInput = z.object({
  fieldId: z.string().describe("Pergunta do formulário (fieldId de forms_get_task_template)"),
  operator: z.enum(["equals", "contains", "filled", "empty"]),
  value: z.string().max(200).optional().describe("Obrigatório em equals e contains: o texto da opção"),
});

const checklistItemInput = z.object({
  id: z.string().min(1).max(64).optional().describe("Mantenha o id das tarefas que já existem; em tarefa nova, invente um curto (ex.: bm) para usar no after_item"),
  title: z.string().trim().min(1).max(CHECKLIST_ITEM_TITLE_MAX),
  sectionId: z.string().nullable().optional().describe("Seção do formulário (bloco do checklist); sem ela, vai para o topo"),
  condition: conditionInput.nullable().optional().describe("Sem condição, a tarefa entra sempre"),
  dueDate: dueDateInput.nullable().optional(),
  responsibleIds: z.array(z.string()).max(CHECKLIST_MAX_RESPONSIBLES).optional().describe("userId de membros do quadro"),
});

const titlePartInput = z.union([
  z.object({ fieldId: z.string().describe("Pergunta obrigatória de texto") }),
  z.object({ text: z.string().max(200) }),
]);

type DueDateInput = z.infer<typeof dueDateInput>;

function describeDue(dueDate: ChecklistDueDate | DueDatePreset | null, titlesById: Map<string, string>): string | null {
  if (!dueDate) return null;
  switch (dueDate.preset) {
    case "today":
      return "hoje";
    case "tomorrow":
      return "amanhã";
    case "end_of_week":
      return "fim da semana";
    case "in_days":
      return `${dueDate.days} dia(s) depois do envio`;
    case "after_item":
      return `${dueDate.days} dia(s) depois de "${titlesById.get(dueDate.itemId) ?? "tarefa removida"}"`;
    default:
      return null;
  }
}

function toCardDueDate(input: DueDateInput, where: string): DueDatePreset {
  if (input.preset === "after_item") throw new Error(`${where}: "after_item" só vale para tarefas do checklist.`);
  if (input.preset === "in_days") {
    if (input.days === undefined) throw new Error(`${where}: mande days em in_days.`);
    return { preset: "in_days", days: input.days };
  }
  return { preset: input.preset };
}

function toChecklistDueDate(input: DueDateInput, where: string, itemIds: Set<string>): ChecklistDueDate {
  if (input.preset !== "after_item") return toCardDueDate(input, where);
  if (input.days === undefined) throw new Error(`${where}: mande days em after_item.`);
  if (!input.itemId || !itemIds.has(input.itemId)) throw new Error(`${where}: o itemId do after_item precisa ser o id de outra tarefa desta lista.`);
  return { preset: "after_item", itemId: input.itemId, days: input.days };
}

async function loadFormContext(form: LoadedForm) {
  const settings = await prisma.formSettings.findUnique({
    where: { formId: form.id },
    select: { trackingId: true, generateActionsConfig: true, tracking: { select: { name: true } } },
  });
  const boards = settings?.trackingId
    ? await prisma.workspace.findMany({
        where: { organizationId: form.organizationId, trackingId: settings.trackingId, isArchived: false },
        orderBy: { createdAt: "asc" },
        select: { id: true, name: true, columns: { orderBy: { order: "asc" }, select: { id: true, name: true } } },
      })
    : [];
  return { settings, boards, config: resolveGenerateActionsConfig(settings?.generateActionsConfig) };
}

async function listBoardMembers(workspaceId: string | null) {
  if (!workspaceId) return [];
  const members = await prisma.workspaceMember.findMany({
    where: { workspaceId },
    select: { user: { select: { id: true, name: true } } },
  });
  return members.map((member) => ({ userId: member.user.id, name: member.user.name }));
}

/** O que a IA e o usuário leem: tudo por nome, com os ids para editar. */
async function describeTemplate(form: LoadedForm, config: GenerateActionsConfig, context: Awaited<ReturnType<typeof loadFormContext>>) {
  const template = config.template ?? EMPTY_ACTION_TEMPLATE;
  const questions = listConditionFields(form.jsonBlock);
  const questionLabel = new Map(questions.map((question) => [question.id, question.label]));
  const sections = listFormSections(form.jsonBlock);
  const sectionTitle = new Map(sections.map((section) => [section.id, section.title]));
  const board = template.workspaceId
    ? context.boards.find((candidate) => candidate.id === template.workspaceId)
    : context.boards[0];
  const members = await listBoardMembers(board?.id ?? null);
  const memberName = new Map(members.map((member) => [member.userId, member.name]));
  const titlesById = new Map(template.checklist.map((item) => [item.id, item.title]));

  return {
    formId: form.id,
    formName: form.name,
    enabled: config.enabled,
    funnel: context.settings?.tracking?.name ?? null,
    board: board
      ? { workspaceId: board.id, name: board.name, isAutomatic: !template.workspaceId }
      : template.workspaceId
        ? { workspaceId: template.workspaceId, name: "quadro não encontrado ou não ligado ao funil", isAutomatic: false }
        : null,
    column: template.columnId
      ? (board?.columns.find((column) => column.id === template.columnId) ?? { id: template.columnId, name: "coluna não encontrada" })
      : (board?.columns[0] ?? null),
    title: template.title.map((token) =>
      token.type === "field" ? { fieldId: token.blockId, question: questionLabel.get(token.blockId) ?? "pergunta removida" } : { text: token.text },
    ),
    cardDueDate: describeDue(template.dueDate, titlesById),
    descriptionFields: template.descriptionFieldIds.map((fieldId) => ({ fieldId, question: questionLabel.get(fieldId) ?? "pergunta removida" })),
    checklist: template.checklist.map((item) => ({
      id: item.id,
      title: item.title,
      section: item.sectionId ? { sectionId: item.sectionId, title: sectionTitle.get(item.sectionId) ?? "seção removida (vai para o topo)" } : null,
      condition: item.condition
        ? {
            fieldId: item.condition.blockId,
            question: questionLabel.get(item.condition.blockId) ?? "pergunta removida",
            operator: item.condition.operator,
            value: item.condition.value,
          }
        : null,
      dueDate: item.dueDate,
      dueDateText: describeDue(item.dueDate, titlesById),
      responsibles: item.responsibleIds.map((userId) => ({ userId, name: memberName.get(userId) ?? "não é membro do quadro (ignorado)" })),
    })),
    available: {
      sections,
      questions: questions.map((question) => ({ fieldId: question.id, question: question.label, type: question.blockType, options: question.options })),
      titleFields: listFillableFields(form.jsonBlock)
        .filter((field) => field.required)
        .map((field) => ({ fieldId: field.id, question: field.label })),
      descriptionFields: listSummaryFields(form.jsonBlock)
        .filter((field) => !field.isSecret)
        .map((field) => ({ fieldId: field.id, question: field.label })),
      boards: context.boards.map((candidate) => ({ workspaceId: candidate.id, name: candidate.name, columns: candidate.columns })),
      boardMembers: members,
    },
    ...(context.settings?.trackingId ? {} : { warning: NO_FUNNEL }),
    ...(context.settings?.trackingId && context.boards.length === 0
      ? { warning: "Nenhum quadro está ligado ao funil deste formulário: ligue o quadro ao funil nas configurações do quadro, senão o card não é criado." }
      : {}),
  };
}

type SetInput = {
  formId: string;
  enabled?: boolean;
  workspaceId?: string | null;
  columnId?: string | null;
  title?: z.infer<typeof titlePartInput>[];
  cardDueDate?: DueDateInput | null;
  descriptionFieldIds?: string[];
  checklist?: z.infer<typeof checklistItemInput>[];
  confirm?: boolean;
};

/** Monta a config nova sobre a atual, recusando o que aponta para algo que não existe. */
async function buildNextConfig(form: LoadedForm, input: SetInput, context: Awaited<ReturnType<typeof loadFormContext>>): Promise<GenerateActionsConfig> {
  if (!context.settings) throw new Error("Este formulário ainda não tem configurações salvas: abra Configurações no editor uma vez.");
  if (!context.settings.trackingId) throw new Error(NO_FUNNEL);
  const current = context.config.template ?? EMPTY_ACTION_TEMPLATE;
  const next: ActionTemplate = { ...current };

  if (input.workspaceId !== undefined) {
    if (input.workspaceId && !context.boards.some((board) => board.id === input.workspaceId)) {
      throw new Error("Quadro não encontrado entre os ligados ao funil do formulário (veja available.boards).");
    }
    next.workspaceId = input.workspaceId;
    if (input.columnId === undefined) next.columnId = null;
  }
  const board = next.workspaceId ? context.boards.find((candidate) => candidate.id === next.workspaceId) : context.boards[0];
  if (input.columnId !== undefined) {
    if (input.columnId && !board?.columns.some((column) => column.id === input.columnId)) {
      throw new Error("Coluna não encontrada no quadro escolhido.");
    }
    next.columnId = input.columnId;
  }

  if (input.title) {
    const titleFieldIds = new Set(listFillableFields(form.jsonBlock).filter((field) => field.required).map((field) => field.id));
    next.title = input.title.map((part): TitleToken => {
      if ("fieldId" in part) {
        if (!titleFieldIds.has(part.fieldId)) throw new Error(`O título só aceita pergunta obrigatória (veja available.titleFields): ${part.fieldId}.`);
        return { type: "field", blockId: part.fieldId };
      }
      return { type: "literal", text: part.text };
    });
  }

  if (input.cardDueDate !== undefined) {
    next.dueDate = input.cardDueDate ? toCardDueDate(input.cardDueDate, "Prazo do card") : null;
  }

  if (input.descriptionFieldIds) {
    const allowed = new Map(listSummaryFields(form.jsonBlock).map((field) => [field.id, field]));
    for (const fieldId of input.descriptionFieldIds) {
      const field = allowed.get(fieldId);
      if (!field) throw new Error(`Pergunta não encontrada para a descrição: ${fieldId}.`);
      if (field.isSecret) throw new Error(`"${field.label}" parece senha e nunca vai para o card.`);
    }
    next.descriptionFieldIds = [...new Set(input.descriptionFieldIds)].slice(0, DESCRIPTION_MAX_FIELDS);
  }

  if (input.checklist) {
    if (input.checklist.length > CHECKLIST_MAX_ITEMS) throw new Error(`No máximo ${CHECKLIST_MAX_ITEMS} tarefas.`);
    const questions = new Map(listConditionFields(form.jsonBlock).map((question) => [question.id, question]));
    const sectionIds = new Set(listFormSections(form.jsonBlock).map((section) => section.id));
    const memberIds = new Set((await listBoardMembers(board?.id ?? null)).map((member) => member.userId));
    const itemIds = input.checklist.map((item) => item.id ?? randomUUID());
    if (new Set(itemIds).size !== itemIds.length) throw new Error("Há tarefas com o mesmo id.");
    const idSet = new Set(itemIds);

    next.checklist = input.checklist.map((item, index): ChecklistItemTemplate => {
      const where = `Tarefa ${index + 1} ("${item.title}")`;
      if (item.sectionId && !sectionIds.has(item.sectionId)) throw new Error(`${where}: seção não encontrada (veja available.sections).`);
      let condition: ChecklistItemTemplate["condition"] = null;
      if (item.condition) {
        const question = questions.get(item.condition.fieldId);
        if (!question) throw new Error(`${where}: pergunta da condição não encontrada.`);
        const needsValue = item.condition.operator === "equals" || item.condition.operator === "contains";
        const value = item.condition.value?.trim() ?? "";
        if (needsValue && !value) throw new Error(`${where}: mande o value da condição.`);
        if (needsValue && question.options.length > 0 && !question.options.some((option) => option.toLowerCase() === value.toLowerCase())) {
          throw new Error(`${where}: "${value}" não é opção de "${question.label}" (${question.options.join(", ")}).`);
        }
        condition = { blockId: question.id, operator: item.condition.operator, value: needsValue ? value : null };
      }
      const otherIds = new Set([...idSet].filter((id) => id !== itemIds[index]));
      const responsibleIds = [...new Set(item.responsibleIds ?? [])];
      const outsider = responsibleIds.find((userId) => !memberIds.has(userId));
      if (outsider) throw new Error(`${where}: o responsável ${outsider} não é membro do quadro (veja available.boardMembers).`);
      return {
        id: itemIds[index],
        title: item.title,
        sectionId: item.sectionId ?? null,
        condition,
        dueDate: item.dueDate ? toChecklistDueDate(item.dueDate, where, otherIds) : null,
        responsibleIds,
      };
    });
  }

  return { enabled: input.enabled ?? context.config.enabled, template: next };
}

export function registerFormTaskTemplateTools(server: McpServer, caller: ExternalAiCaller, deps: TaskTemplateToolDeps) {
  server.registerTool(
    "forms_get_task_template",
    {
      description:
        "Mostra o \"Gerar tarefas\" do formulário: o card que cada resposta cria (quadro, coluna, título, prazo, resumo da resposta na descrição) e o checklist com as condições. Traz em available as seções, perguntas, quadros ligados ao funil e membros do quadro, com os ids para usar em forms_set_task_template.",
      inputSchema: { formId: z.string() },
    },
    ({ formId }) =>
      deps.run(caller, async () => {
        const form = await deps.loadForm(caller, formId, "view");
        const context = await loadFormContext(form);
        return describeTemplate(form, context.config, context);
      }),
  );

  server.registerTool(
    "forms_set_task_template",
    {
      description: `Monta o "Gerar tarefas" do formulário. Mande só o que muda; checklist, quando mandado, substitui a lista inteira (mande as tarefas que ficam, com o id delas). Sem confirm, devolve como vai ficar e não grava: mostre ao usuário e só chame de novo com confirm=true depois do sim. Cada resposta nova passa a criar o card assim. ${deps.reloadEditorNote}`,
      inputSchema: {
        formId: z.string(),
        enabled: z.boolean().optional().describe("Liga ou desliga a criação do card"),
        workspaceId: z.string().nullable().optional().describe("Quadro (available.boards); null = o primeiro quadro do funil"),
        columnId: z.string().nullable().optional().describe("Coluna do quadro; null = a primeira"),
        title: z.array(titlePartInput).max(20).optional().describe('Título do card em partes, ex.: [{"fieldId":"..."},{"text":" · Implantação"}]'),
        cardDueDate: dueDateInput.nullable().optional(),
        descriptionFieldIds: z.array(z.string()).max(DESCRIPTION_MAX_FIELDS).optional().describe("Perguntas cujas respostas vão para a descrição do card, na ordem"),
        checklist: z.array(checklistItemInput).max(CHECKLIST_MAX_ITEMS).optional(),
        confirm: z.boolean().optional().describe("true só depois de mostrar o resumo ao usuário e ele confirmar"),
      },
    },
    (input) =>
      deps.run(caller, async () => {
        const form = await deps.loadForm(caller, input.formId, "edit");
        const context = await loadFormContext(form);
        const nextConfig = await buildNextConfig(form, input, context);
        const preview = await describeTemplate(form, nextConfig, context);
        if (!input.confirm) {
          return { saved: false, preview, next: "Mostre isto ao usuário e chame de novo com confirm=true se ele confirmar." };
        }
        await prisma.formSettings.update({
          where: { formId: form.id },
          data: { generateActionsConfig: nextConfig as unknown as Prisma.InputJsonValue },
        });
        await deps.logEdit(caller, form.organizationId, form, `Configurou as tarefas geradas pelo formulário "${form.name}"`);
        return { saved: true, template: preview };
      }),
  );
}
