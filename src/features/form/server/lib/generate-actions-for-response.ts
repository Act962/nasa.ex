/**
 * Gera a Action configurada a partir de uma resposta FINALIZADA do formulário.
 * Chamado sincronamente pós-commit no handler de submit, isolado em try/catch —
 * uma falha aqui nunca derruba o submit já commitado.
 *
 * Regras de negócio (ver plano Form → Actions):
 *  - Config desabilitada / sem template → no-op.
 *  - Título = tokens (campo→valor da resposta / literal→texto) concatenados.
 *  - Capa = imagem de um campo ImageUpload (índice escolhido), key verbatim.
 *  - Vencimento = preset relativo ao horário do envio.
 *  - Descrição = resumo das perguntas escolhidas (nunca campo de senha).
 *  - Checklist = itens do modelo que passam na condição, em blocos por seção
 *    (spec 0180). Responsável só se ainda for membro do quadro (RF-5).
 *  - Sem workspace/coluna resolvível → skip gracioso (conexão é opcional).
 *  - createdBy = dono do form (submit é anônimo).
 */
import { randomUUID } from "node:crypto";
import dayjs from "dayjs";
import { Prisma } from "@/generated/prisma/client";
import { LeadAction } from "@/generated/prisma/enums";
import prisma from "@/lib/prisma";
import { readValue } from "@/features/form/lib/derive-response-label";
import {
  resolveGenerateActionsConfig,
  type ActionTemplate,
  type TitleToken,
} from "@/features/form/lib/generate-actions-config";
import {
  buildChecklistPlan,
  resolveDueDatePreset,
  type ChecklistPlan,
} from "@/features/form/lib/build-action-checklist";
import { buildResponseSummary, summaryToDescription } from "@/features/form/lib/build-response-summary";
import { recordLeadHistory } from "@/app/router/leads/utils/history";

type GenerateActionsInput = {
  form: {
    id: string;
    userId: string;
    organizationId: string;
    name: string;
    jsonBlock: unknown;
    /** FormSettings.trackingId — usado no fallback automático de workspace. */
    trackingId: string | null;
  };
  formResponse: {
    id: string;
    jsonResponse: unknown;
    leadId: string | null;
  };
  /** Valor cru de FormSettings.generateActionsConfig. */
  config: unknown;
};

export type GenerateActionsResult =
  | { created: string[] }
  | { skipped: "disabled" | "no_target" };

function parseJsonResponse(jsonResponse: unknown): Record<string, unknown> {
  if (!jsonResponse) return {};
  if (typeof jsonResponse === "string") {
    try {
      const parsed = JSON.parse(jsonResponse);
      return parsed && typeof parsed === "object"
        ? (parsed as Record<string, unknown>)
        : {};
    } catch {
      return {};
    }
  }
  if (typeof jsonResponse === "object") {
    return jsonResponse as Record<string, unknown>;
  }
  return {};
}

function buildTitle(
  tokens: TitleToken[],
  response: Record<string, unknown>,
  fallback: string,
): string {
  const composed = tokens
    .map((token) =>
      token.type === "literal"
        ? token.text
        : readValue(response[token.blockId]) ?? "",
    )
    .join("")
    .trim();
  return composed || fallback;
}

/** Lê a key da imagem escolhida (meta.images[index], com fallback pro CSV `value`). */
function resolveCoverKey(
  entry: unknown,
  index: number,
): string | null {
  if (!entry || typeof entry !== "object") return null;
  const meta = (entry as { meta?: { images?: Array<{ url?: unknown }> } }).meta;
  const image = meta?.images?.[index];
  if (image && typeof image.url === "string" && image.url.trim()) {
    return image.url;
  }
  const value = (entry as { value?: unknown }).value;
  if (typeof value === "string" && value.trim()) {
    const parts = value.split(",").map((part) => part.trim()).filter(Boolean);
    return parts[index] ?? null;
  }
  return null;
}

async function resolveTarget(
  template: ActionTemplate,
  form: GenerateActionsInput["form"],
): Promise<{ workspaceId: string; columnId: string; trackingId: string | null } | null> {
  // A action herda o tracking do form (coerência lead↔action, como
  // createActionByLead). Sem tracking no form não há destino válido; e o
  // workspace escolhido precisa pertencer a esse tracking.
  if (!form.trackingId) return null;

  const workspace = template.workspaceId
    ? await prisma.workspace.findFirst({
        where: {
          id: template.workspaceId,
          organizationId: form.organizationId,
          trackingId: form.trackingId,
        },
        select: { id: true, trackingId: true },
      })
    : await prisma.workspace.findFirst({
        where: { organizationId: form.organizationId, trackingId: form.trackingId },
        orderBy: { createdAt: "asc" },
        select: { id: true, trackingId: true },
      });

  if (!workspace) return null;

  const column = template.columnId
    ? await prisma.workspaceColumn.findFirst({
        where: { id: template.columnId, workspaceId: workspace.id },
        select: { id: true },
      })
    : await prisma.workspaceColumn.findFirst({
        where: { workspaceId: workspace.id },
        orderBy: { order: "asc" },
        select: { id: true },
      });

  if (!column) return null;

  return {
    workspaceId: workspace.id,
    columnId: column.id,
    trackingId: workspace.trackingId,
  };
}

/**
 * Pauta da action: o form gerador na posição 0, seguido dos extras da config.
 * Os extras são relidos do banco porque a config é JSON livre — pode apontar
 * pra form apagado, despublicado ou de outra org (spec 0002, CB-14).
 */
async function resolvePautaFormIds(
  attachFormIds: string[],
  form: GenerateActionsInput["form"],
): Promise<string[]> {
  const extraIds = attachFormIds.filter((formId) => formId !== form.id);
  if (extraIds.length === 0) return [form.id];

  const attachableForms = await prisma.form.findMany({
    where: {
      id: { in: extraIds },
      organizationId: form.organizationId,
      published: true,
    },
    select: { id: true },
  });

  const attachableIds = new Set(attachableForms.map((attachable) => attachable.id));
  return [form.id, ...extraIds.filter((formId) => attachableIds.has(formId))];
}

async function loadWorkspaceMemberIds(
  plan: ChecklistPlan,
  workspaceId: string,
): Promise<Set<string>> {
  const requestedIds = new Set(
    [...plan.ungrouped, ...plan.groups.flatMap((group) => group.items)].flatMap(
      (item) => item.responsibleIds,
    ),
  );
  if (requestedIds.size === 0) return new Set();
  const members = await prisma.workspaceMember.findMany({
    where: { workspaceId, userId: { in: [...requestedIds] } },
    select: { userId: true },
  });
  return new Set(members.map((member) => member.userId));
}

/** Gerais no topo, depois um bloco por seção; ids gerados aqui para ligar os responsáveis. */
async function createChecklist(
  tx: Prisma.TransactionClient,
  actionId: string,
  plan: ChecklistPlan,
  memberIds: Set<string>,
): Promise<void> {
  if (plan.ungrouped.length === 0 && plan.groups.length === 0) return;

  const groupRows = plan.groups.map((group, index) => ({
    id: randomUUID(),
    name: group.title,
    order: index,
    actionId,
  }));
  if (groupRows.length > 0) {
    await tx.subActionGroup.createMany({ data: groupRows });
  }

  const itemRows: Prisma.SubActionsCreateManyInput[] = [];
  const responsibleRows: Prisma.SubActionUserResponsibleCreateManyInput[] = [];
  const pushItems = (
    items: ChecklistPlan["ungrouped"],
    groupId: string | null,
  ) => {
    for (const item of items) {
      const subActionId = randomUUID();
      itemRows.push({
        id: subActionId,
        title: item.title,
        finishDate: item.finishDate,
        actionId,
        groupId,
        order: itemRows.length,
      });
      for (const userId of item.responsibleIds) {
        if (memberIds.has(userId)) responsibleRows.push({ userId, subActionId });
      }
    }
  };

  pushItems(plan.ungrouped, null);
  plan.groups.forEach((group, index) => pushItems(group.items, groupRows[index].id));

  await tx.subActions.createMany({ data: itemRows });
  if (responsibleRows.length > 0) {
    await tx.subActionUserResponsible.createMany({
      data: responsibleRows,
      skipDuplicates: true,
    });
  }
}

export async function generateActionsForResponse(
  input: GenerateActionsInput,
): Promise<GenerateActionsResult> {
  const { form, formResponse } = input;
  const config = resolveGenerateActionsConfig(input.config);
  if (!config.enabled || !config.template) return { skipped: "disabled" };

  const template = config.template;
  const target = await resolveTarget(template, form);
  if (!target) return { skipped: "no_target" };

  const response = parseJsonResponse(formResponse.jsonResponse);
  const title = buildTitle(template.title, response, form.name);
  const coverImage = template.coverImage
    ? resolveCoverKey(response[template.coverImage.blockId], template.coverImage.index)
    : null;
  const submittedAt = dayjs();
  const dueDate = resolveDueDatePreset(template.dueDate, submittedAt);
  const checklistPlan = buildChecklistPlan({
    checklist: template.checklist,
    jsonBlock: form.jsonBlock,
    response,
    now: submittedAt,
  });
  const description = summaryToDescription(
    buildResponseSummary({
      fieldIds: template.descriptionFieldIds,
      jsonBlock: form.jsonBlock,
      response,
    }),
  );
  const memberIds = await loadWorkspaceMemberIds(checklistPlan, target.workspaceId);

  const firstAction = await prisma.action.findFirst({
    where: { columnId: target.columnId },
    orderBy: { order: "asc" },
    select: { order: true },
  });
  const order = firstAction
    ? Prisma.Decimal.sub(firstAction.order, 1)
    : new Prisma.Decimal(0);

  const pautaFormIds = await resolvePautaFormIds(template.attachFormIds, form);

  const action = await prisma.$transaction(async (tx) => {
    const created = await tx.action.create({
      data: {
        title,
        description,
        coverImage,
        dueDate,
        workspaceId: target.workspaceId,
        columnId: target.columnId,
        trackingId: target.trackingId,
        organizationId: form.organizationId,
        createdBy: form.userId,
        leadId: formResponse.leadId ?? undefined,
        order,
        formResponseId: formResponse.id,
      },
      select: { id: true },
    });

    // `updateMany` com guarda `actionId: null` em vez de `update`: se a
    // resposta já pertencer a outra tarefa, ela NÃO é roubada em silêncio.
    await tx.formResponses.updateMany({
      where: { id: formResponse.id, actionId: null },
      data: { actionId: created.id },
    });

    await tx.actionForm.createMany({
      data: pautaFormIds.map((formId, index) => ({
        actionId: created.id,
        formId,
        order: index,
      })),
      skipDuplicates: true,
    });

    await createChecklist(tx, created.id, checklistPlan, memberIds);

    if (formResponse.leadId) {
      await recordLeadHistory({
        leadId: formResponse.leadId,
        userId: form.userId,
        action: LeadAction.ACTIVE,
        notes: `Ação criada pelo formulário: ${title}`,
        tx,
      });
    }

    return created;
  });

  return { created: [action.id] };
}
