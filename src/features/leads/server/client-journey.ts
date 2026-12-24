import "server-only";
import { randomUUID } from "node:crypto";
import { ORPCError } from "@orpc/server";
import { Prisma } from "@/generated/prisma/client";
import prisma from "@/lib/prisma";
import { hasClientMessage, parseStageItems } from "../lib/client-journey-template";
import { notifyClientJourneyItemDone } from "./client-journey-messages";
import { logActivity } from "@/features/admin/lib/activity-logger";
import { hasActionCreatedWorkflow, sendWorkspaceWorkflowEvent } from "@/inngest/utils";
import { STEPS_QUERY } from "@/features/actions/server/lib/sub-action-steps";
import { resolveActionAccess } from "@/features/actions/server/lib/can-edit-action";

// Jornada do cliente (spec 0193): o card do Workspace ligado ao lead é a etapa, e o checklist dele é o "o que falta".

export const DEFAULT_CLIENT_PANEL_LABEL = "Acompanhamento";
export const DEFAULT_JOURNEY_STAGE_LABEL = "Etapa";
const MANAGER_ROLES = new Set(["owner", "admin", "moderador"]);
const PANEL_ITEM_SELECT = {
  id: true,
  title: true,
  description: true,
  isDone: true,
  finishDate: true,
  isClientVisible: true,
  completedByFormId: true,
  templateItemId: true,
  clientNotifiedAt: true,
  responsibles: { select: { user: { select: { id: true, name: true, image: true } } } },
  steps: STEPS_QUERY,
  files: { orderBy: { createdAt: "desc" }, take: 10, select: { id: true, name: true, fileUrl: true, mimeType: true } },
} satisfies Prisma.SubActionsSelect;
const RECENT_MESSAGES = 20;
const LISTED_DOCUMENTS = 5;

export interface OrgContext {
  id: string;
  members: unknown;
}

export interface PanelActor {
  id: string;
  name: string;
  email: string;
  image?: string | null;
}

export function isOrgManager(org: OrgContext, userId: string): boolean {
  const members = Array.isArray(org.members) ? (org.members as { userId?: string; role?: string }[]) : [];
  const member = members.find((item) => item.userId === userId);
  return !!member?.role && member.role.split(",").some((role) => MANAGER_ROLES.has(role.trim()));
}

export function assertOrgManager(org: OrgContext, userId: string) {
  if (!isOrgManager(org, userId)) throw new ORPCError("FORBIDDEN", { message: "Só o dono ou um administrador da empresa pode configurar isso." });
}

/** Lead da empresa que a pessoa enxerga: participante do funil ou gestor da empresa. Fora disso, "não encontrado". */
export async function requireVisibleLead(org: OrgContext, userId: string, leadId: string) {
  const lead = await prisma.lead.findFirst({
    where: {
      id: leadId,
      tracking: {
        organizationId: org.id,
        ...(isOrgManager(org, userId) ? {} : { participants: { some: { userId } } }),
      },
    },
    select: {
      id: true,
      name: true,
      trackingId: true,
    },
  });
  if (!lead) throw new ORPCError("NOT_FOUND", { message: "Cliente não encontrado" });
  return lead;
}

async function findActiveJourneyAction(leadId: string, workspaceId: string) {
  return prisma.action.findFirst({
    where: { leadId, workspaceId, isArchived: false },
    orderBy: { createdAt: "desc" },
    select: { id: true, columnId: true, workspaceId: true, title: true, organizationId: true },
  });
}

/**
 * Jornada aberta no painel: a pedida (se o cliente está nela), senão a mais recente dele. Só quadros marcados
 * como jornada, da empresa (D-7).
 */
export async function resolveLeadJourney({
  organizationId,
  leadId,
  workspaceId,
}: {
  organizationId: string;
  leadId: string;
  workspaceId?: string | null;
}) {
  const [cards, boards] = await Promise.all([
    prisma.action.findMany({
      where: { leadId, isArchived: false, workspace: { organizationId, isClientJourney: true, isArchived: false } },
      orderBy: { createdAt: "desc" },
      take: 20,
      select: { workspaceId: true },
    }),
    prisma.workspace.findMany({
      where: { organizationId, isClientJourney: true, isArchived: false },
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    }),
  ]);
  const activeIds = [...new Set(cards.map((card) => card.workspaceId))];
  const currentId = (workspaceId && activeIds.includes(workspaceId) ? workspaceId : activeIds[0]) ?? null;
  return {
    workspaceId: currentId,
    active: boards.filter((board) => activeIds.includes(board.id)),
    available: boards.filter((board) => !activeIds.includes(board.id)),
  };
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Checklist do card do cliente (RF-4). Card novo recebe os blocos de todas as etapas de uma vez; depois, só a etapa
 * atual é completada, se faltar (etapa criada mais tarde): bloco que a equipe apagou de outra etapa não volta.
 * O prazo conta da entrada na etapa, então os itens das próximas nascem sem data (`enterJourneyStage` preenche).
 * Idempotente: o índice único (card, etapa) recusa bloco repetido, mesmo com dois pedidos ao mesmo tempo.
 */
export async function ensureJourneyChecklist(actionId: string): Promise<boolean> {
  const action = await prisma.action.findUnique({
    where: { id: actionId },
    select: {
      columnId: true,
      leadId: true,
      workspaceId: true,
      workspace: {
        select: {
          organizationId: true,
          isClientJourney: true,
          columns: { orderBy: { order: "asc" }, select: { id: true, name: true, checklistTemplate: true } },
        },
      },
      subActionGroups: { where: { stageColumnId: { not: null } }, select: { stageColumnId: true } },
    },
  });
  // Só o card de um cliente vira jornada: tarefas comuns do quadro não ganham itens.
  if (!action?.columnId || !action.leadId || !action.workspace.isClientJourney) return false;
  const isNewCard = action.subActionGroups.length === 0;
  const existingStageIds = new Set(action.subActionGroups.map((group) => group.stageColumnId));
  const stages = action.workspace.columns
    .map((column, order) => ({ ...column, order, groupId: randomUUID(), items: parseStageItems(column) }))
    .filter((stage) => stage.items.length > 0 && !existingStageIds.has(stage.id) && (isNewCard || stage.id === action.columnId));
  if (stages.length === 0) return false;

  const templateItems = stages.flatMap((stage) => stage.items);
  const responsibleIds = [...new Set(templateItems.flatMap((item) => (item.responsibleId ? [item.responsibleId] : [])))];
  const formIds = [...new Set(templateItems.flatMap((item) => (item.formId ? [item.formId] : [])))];
  const [workspaceMembers, orgForms] = await Promise.all([
    responsibleIds.length
      ? prisma.workspaceMember.findMany({ where: { workspaceId: action.workspaceId, userId: { in: responsibleIds } }, select: { userId: true } })
      : [],
    formIds.length ? prisma.form.findMany({ where: { id: { in: formIds }, organizationId: action.workspace.organizationId }, select: { id: true } }) : [],
  ]);
  const allowedResponsibles = new Set(workspaceMembers.map((member) => member.userId));
  const allowedForms = new Set(orgForms.map((form) => form.id));
  const now = Date.now();
  const rows = stages.flatMap((stage) =>
    stage.items.map((item, order) => ({
      id: randomUUID(),
      responsibleId: item.responsibleId && allowedResponsibles.has(item.responsibleId) ? item.responsibleId : null,
      data: {
        actionId,
        groupId: stage.groupId,
        title: item.title,
        templateItemId: item.id,
        order,
        finishDate: stage.id === action.columnId && item.dueInDays != null ? new Date(now + item.dueInDays * DAY_MS) : null,
        isClientVisible: item.isClientVisible ?? false,
        completedByFormId: item.formId && allowedForms.has(item.formId) ? item.formId : null,
      },
    })),
  );

  try {
    await prisma.$transaction([
      prisma.subActionGroup.createMany({
        data: stages.map((stage) => ({ id: stage.groupId, actionId, name: stage.name, stageColumnId: stage.id, order: stage.order })),
      }),
      prisma.subActions.createMany({ data: rows.map((row) => ({ id: row.id, ...row.data })) }),
      prisma.subActionUserResponsible.createMany({
        data: rows.flatMap((row) => (row.responsibleId ? [{ subActionId: row.id, userId: row.responsibleId }] : [])),
      }),
    ]);
    return true;
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return false;
    throw error;
  }
}

/** O cliente chegou numa etapa: os itens dela, ainda sem data e abertos, ganham o prazo contado de agora. */
export async function enterJourneyStage(actionId: string): Promise<void> {
  await ensureJourneyChecklist(actionId);
  const action = await prisma.action.findUnique({
    where: { id: actionId },
    select: { workspace: { select: { isClientJourney: true } }, column: { select: { id: true, checklistTemplate: true } } },
  });
  if (!action?.column || !action.workspace.isClientJourney) return;
  const stage = action.column;
  const now = Date.now();
  await prisma.$transaction(
    parseStageItems(stage).flatMap((item) =>
      item.dueInDays != null
        ? [
            prisma.subActions.updateMany({
              where: { actionId, templateItemId: item.id, isDone: false, finishDate: null, group: { stageColumnId: stage.id } },
              data: { finishDate: new Date(now + item.dueInDays * DAY_MS) },
            }),
          ]
        : [],
    ),
  );
}

/** Efeitos colaterais do card: não podem derrubar a criação ou o movimento já gravados. */
export async function ensureJourneyChecklistSafely(actionId: string) {
  await ensureJourneyChecklist(actionId).catch((error: unknown) =>
    console.error("[client-journey] falha ao montar o checklist do cliente", { actionId, error }),
  );
}

export async function enterJourneyStageSafely(actionId: string) {
  await enterJourneyStage(actionId).catch((error: unknown) =>
    console.error("[client-journey] falha ao entrar na etapa da jornada", { actionId, error }),
  );
}

/** Uma jornada tem no máximo um card ativo por cliente (CA-2). O lock faz dois pedidos juntos esperarem um pelo outro. */
async function findJourneyCardLocked(tx: Prisma.TransactionClient, leadId: string, workspaceId: string) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`client-journey:${leadId}:${workspaceId}`}))`;
  return tx.action.findFirst({ where: { leadId, workspaceId, isArchived: false }, select: { id: true } });
}

/** Cliente escolhido na janela "Nova ação" (RF-24): da mesma empresa, e só em quadro de acompanhamento. */
export async function findJourneyLead(leadId: string, workspaceId: string, organizationId: string) {
  const [lead, board] = await Promise.all([
    prisma.lead.findFirst({ where: { id: leadId, tracking: { organizationId } }, select: { id: true, name: true, trackingId: true } }),
    prisma.workspace.findFirst({ where: { id: workspaceId, organizationId, isClientJourney: true }, select: { id: true } }),
  ]);
  if (!lead) throw new ORPCError("NOT_FOUND", { message: "Cliente não encontrado" });
  if (!board) throw new ORPCError("BAD_REQUEST", { message: "Só quadros de acompanhamento têm cliente no card." });
  return lead;
}

export async function assertLeadOutOfJourney(tx: Prisma.TransactionClient, lead: { id: string; name: string }, workspaceId: string) {
  if (await findJourneyCardLocked(tx, lead.id, workspaceId)) {
    throw new ORPCError("CONFLICT", { message: `${lead.name} já está neste acompanhamento.` });
  }
}

/** Cards que mudam de quadro: recusa se algum cliente já tem card ativo na jornada de destino (CA-2). */
export async function assertCardsCanEnterJourney(tx: Prisma.TransactionClient, actionIds: string[], workspaceId: string) {
  // Ordem fixa: dois lotes ao mesmo tempo pegam as travas na mesma sequência.
  const cards = await tx.action.findMany({
    where: { id: { in: actionIds }, isArchived: false, leadId: { not: null }, workspaceId: { not: workspaceId } },
    orderBy: { leadId: "asc" },
    select: { lead: { select: { id: true, name: true } } },
  });
  if (cards.length === 0) return;
  const board = await tx.workspace.findFirst({ where: { id: workspaceId, isClientJourney: true }, select: { id: true } });
  if (!board) return;
  const enteringLeadIds = new Set<string>();
  for (const { lead } of cards) {
    if (!lead) continue;
    if (enteringLeadIds.has(lead.id)) throw new ORPCError("CONFLICT", { message: `${lead.name} tem dois cards nesta seleção.` });
    enteringLeadIds.add(lead.id);
    await assertLeadOutOfJourney(tx, lead, workspaceId);
  }
}

/** Restaurar card arquivado: recusa se o cliente já tem outro card ativo na mesma jornada (CA-2). */
export async function assertCardCanBeRestored(tx: Prisma.TransactionClient, actionId: string) {
  const card = await tx.action.findFirst({
    where: { id: actionId, isArchived: true, workspace: { isClientJourney: true } },
    select: { workspaceId: true, lead: { select: { id: true, name: true } } },
  });
  if (card?.lead) await assertLeadOutOfJourney(tx, card.lead, card.workspaceId);
}

/** Mesclar leads: se os dois estão na mesma jornada, o card da origem é arquivado e fica o do destino (CA-2). */
export async function archiveRepeatedJourneyCards(tx: Prisma.TransactionClient, sourceLeadId: string, targetLeadId: string) {
  const sourceCards = await tx.action.findMany({
    where: { leadId: sourceLeadId, isArchived: false, workspace: { isClientJourney: true } },
    orderBy: { workspaceId: "asc" },
    select: { id: true, workspaceId: true },
  });
  for (const card of sourceCards) {
    if (await findJourneyCardLocked(tx, targetLeadId, card.workspaceId)) await tx.action.update({ where: { id: card.id }, data: { isArchived: true } });
  }
}

/** Cria o card da jornada na primeira etapa, com o checklist de todas elas (RF-3). Dois cliques ao mesmo tempo criam um card só (CA-2). */
export async function startClientJourney({
  org,
  actor,
  leadId,
  workspaceId,
}: {
  org: OrgContext;
  actor: PanelActor;
  leadId: string;
  workspaceId: string;
}) {
  const lead = await requireVisibleLead(org, actor.id, leadId);
  const board = await prisma.workspace.findFirst({
    where: { id: workspaceId, organizationId: org.id, isClientJourney: true, isArchived: false },
    select: { id: true },
  });
  if (!board) throw new ORPCError("NOT_FOUND", { message: "Jornada não encontrada." });

  const result = await prisma.$transaction(async (tx) => {
    const existing = await findJourneyCardLocked(tx, leadId, workspaceId);
    if (existing) return { actionId: existing.id, isNew: false };
    const firstColumn = await tx.workspaceColumn.findFirst({ where: { workspaceId }, orderBy: { order: "asc" }, select: { id: true } });
    if (!firstColumn) throw new ORPCError("BAD_REQUEST", { message: "Esta jornada ainda não tem etapas." });
    const firstInColumn = await tx.action.findFirst({ where: { columnId: firstColumn.id }, orderBy: { order: "asc" }, select: { order: true } });
    const action = await tx.action.create({
      data: {
        title: lead.name,
        workspaceId,
        columnId: firstColumn.id,
        organizationId: org.id,
        trackingId: lead.trackingId,
        leadId,
        createdBy: actor.id,
        order: firstInColumn ? Prisma.Decimal.sub(firstInColumn.order, 1) : new Prisma.Decimal(0),
        participants: { create: [{ userId: actor.id }] },
      },
      select: { id: true },
    });
    return { actionId: action.id, isNew: true };
  });

  if (result.isNew) {
    await ensureJourneyChecklistSafely(result.actionId);
    try {
      if (await hasActionCreatedWorkflow(workspaceId)) {
        await sendWorkspaceWorkflowEvent({ trigger: "WS_ACTION_CREATED", workspaceId, actionId: result.actionId });
      }
    } catch (error) {
      console.error("[client-journey] falha ao avisar as automações do quadro", error);
    }
    await logActivity({
      organizationId: org.id,
      userId: actor.id,
      userName: actor.name,
      userEmail: actor.email,
      userImage: actor.image,
      appSlug: "workspace",
      subAppSlug: "workspace-actions",
      featureKey: "workspace.action.created",
      action: "client_journey_started",
      actionLabel: `Iniciou o acompanhamento de "${lead.name}"`,
      resource: lead.name,
      resourceId: result.actionId,
      metadata: { leadId },
    });
  }
  return result;
}

export async function getOrgPanelLabels(organizationId: string) {
  const org = await prisma.organization.findUnique({
    where: { id: organizationId },
    select: { clientPanelLabel: true, journeyStageLabel: true },
  });
  return {
    panelLabel: org?.clientPanelLabel?.trim() || DEFAULT_CLIENT_PANEL_LABEL,
    stageLabel: org?.journeyStageLabel?.trim() || DEFAULT_JOURNEY_STAGE_LABEL,
  };
}

export async function updateOrgPanelLabels(organizationId: string, labels: { panelLabel: string | null; stageLabel: string | null }) {
  await prisma.organization.update({
    where: { id: organizationId },
    data: { clientPanelLabel: labels.panelLabel || null, journeyStageLabel: labels.stageLabel || null },
  });
  return getOrgPanelLabels(organizationId);
}

/** Tudo do painel em consultas fixas (RNF-1). Valores só para quem pode ver produtos do lead (RF-12). */
export async function getClientPanel({
  org,
  userId,
  leadId,
  canSeeValues,
  workspaceId: requestedWorkspaceId,
}: {
  org: OrgContext;
  userId: string;
  leadId: string;
  canSeeValues: boolean;
  workspaceId?: string | null;
}) {
  const lead = await requireVisibleLead(org, userId, leadId);
  const journeys = await resolveLeadJourney({ organizationId: org.id, leadId, workspaceId: requestedWorkspaceId });
  const { workspaceId } = journeys;
  const now = new Date();

  const [labels, workspace, action, appointments, lastOutcome, contracts, proposals] = await Promise.all([
    getOrgPanelLabels(org.id),
    workspaceId
      ? prisma.workspace.findFirst({
          where: { id: workspaceId, organizationId: org.id },
          select: { id: true, name: true, columns: { orderBy: { order: "asc" }, select: { id: true, name: true, color: true, checklistTemplate: true } } },
        })
      : null,
    workspaceId ? findActiveJourneyAction(leadId, workspaceId) : null,
    prisma.appointment.findMany({
      where: { leadId, agenda: { organizationId: org.id }, startsAt: { gte: now }, status: { notIn: ["CANCELLED", "NO_SHOW"] } },
      orderBy: { startsAt: "asc" },
      take: 3,
      select: { id: true, startsAt: true, status: true, agenda: { select: { name: true } }, room: { select: { name: true } } },
    }),
    prisma.appointment.findFirst({
      where: { leadId, agenda: { organizationId: org.id }, outcomeAt: { not: null } },
      orderBy: { outcomeAt: "desc" },
      select: { id: true, startsAt: true, nextReturnAt: true, isDischarge: true, outcomeNote: true, agenda: { select: { name: true } }, nextReturnAgenda: { select: { name: true } } },
    }),
    prisma.forgeContract.findMany({
      where: { leadId, organizationId: org.id },
      orderBy: { createdAt: "desc" },
      take: LISTED_DOCUMENTS,
      select: { id: true, number: true, status: true, value: true, createdAt: true },
    }),
    prisma.forgeProposal.findMany({
      where: { clientId: leadId, organizationId: org.id },
      orderBy: { createdAt: "desc" },
      take: LISTED_DOCUMENTS,
      select: { id: true, number: true, title: true, status: true, createdAt: true },
    }),
  ]);

  let journey = null;
  if (action && workspace) {
    if (action.columnId) await ensureJourneyChecklistSafely(action.id);
    const [groups, looseItems, messages, access, workspaceMembers] = await Promise.all([
      prisma.subActionGroup.findMany({
        where: { actionId: action.id },
        orderBy: { order: "asc" },
        select: {
          id: true,
          name: true,
          stageColumnId: true,
          subActions: {
            orderBy: { order: "asc" },
            select: PANEL_ITEM_SELECT,
          },
        },
      }),
      prisma.subActions.findMany({
        where: { actionId: action.id, groupId: null },
        orderBy: { order: "asc" },
        select: PANEL_ITEM_SELECT,
      }),
      prisma.actionChatMessage.findMany({
        where: { actionId: action.id, isDeleted: false },
        orderBy: { createdAt: "desc" },
        take: RECENT_MESSAGES,
        select: { id: true, body: true, fileName: true, mediaType: true, createdAt: true, senderName: true, sender: { select: { id: true, name: true, image: true } } },
      }),
      resolveActionAccess(action.id, { userId, org }),
      prisma.workspaceMember.findMany({ where: { workspaceId: action.workspaceId }, select: { user: { select: { id: true, name: true } } } }),
    ]);
    // Itens do modelo com mensagem: o painel avisa antes de a pessoa marcar (RF-19).
    const messageItemIds = new Set(
      workspace.columns.flatMap((column) =>
        parseStageItems(column).flatMap((item) => (hasClientMessage(item.message) ? [item.id] : [])),
      ),
    );
    const toPanelItem = <Item extends { templateItemId: string | null }>({ templateItemId, ...item }: Item) => ({
      ...item,
      hasClientMessage: templateItemId !== null && messageItemIds.has(templateItemId),
    });
    const panelGroups = groups.map((group) => ({ ...group, subActions: group.subActions.map(toPanelItem) }));
    journey = {
      actionId: action.id,
      workspaceId: action.workspaceId,
      currentStageId: action.columnId,
      groups:
        looseItems.length > 0
          ? [{ id: "loose", name: "Outros itens", stageColumnId: null, subActions: looseItems.map(toPanelItem) }, ...panelGroups]
          : panelGroups,
      messages: messages.reverse(),
      // Mesma regra do card no Workspace: gestor, dono do quadro, quem criou ou participa (RF-14).
      canEditItems: access?.canEdit ?? false,
      members: workspaceMembers.map((member) => member.user),
    };
  }

  return {
    lead: { id: lead.id, name: lead.name },
    labels,
    canSeeValues,
    board: workspace
      ? { id: workspace.id, name: workspace.name, stages: workspace.columns.map(({ id, name, color }) => ({ id, name, color })) }
      : null,
    journeys: { active: journeys.active, available: journeys.available },
    canConfigure: isOrgManager(org, userId),
    journey,
    appointments,
    lastOutcome,
    contracts: contracts.map((contract) => ({ ...contract, value: canSeeValues ? Number(contract.value) : null })),
    proposals,
  };
}

/** Editar nome, prazo e responsável de um item pelo painel, com a mesma permissão de editar o card (RF-14). */
export async function updateClientJourneyItem({
  org,
  userId,
  leadId,
  subActionId,
  title,
  finishDate,
  responsibleId,
  isClientVisible,
  completedByFormId,
}: {
  org: OrgContext;
  userId: string;
  leadId: string;
  subActionId: string;
  title?: string;
  finishDate?: Date | null;
  responsibleId?: string | null;
  isClientVisible?: boolean;
  completedByFormId?: string | null;
}) {
  await requireVisibleLead(org, userId, leadId);
  const item = await prisma.subActions.findFirst({
    where: { id: subActionId, action: { leadId, workspace: { organizationId: org.id } } },
    select: { id: true, actionId: true, action: { select: { workspaceId: true } } },
  });
  if (!item) throw new ORPCError("NOT_FOUND", { message: "Item não encontrado" });
  const access = await resolveActionAccess(item.actionId, { userId, org });
  if (!access?.canEdit) throw new ORPCError("FORBIDDEN", { message: "Você não pode editar este acompanhamento." });
  if (responsibleId) {
    const member = await prisma.workspaceMember.findUnique({
      where: { workspaceId_userId: { workspaceId: item.action.workspaceId, userId: responsibleId } },
      select: { userId: true },
    });
    if (!member) throw new ORPCError("BAD_REQUEST", { message: "O responsável precisa ser membro do quadro." });
  }
  if (completedByFormId) {
    const form = await prisma.form.findFirst({ where: { id: completedByFormId, organizationId: org.id }, select: { id: true } });
    if (!form) throw new ORPCError("BAD_REQUEST", { message: "Formulário não encontrado." });
  }
  await prisma.$transaction(async (tx) => {
    await tx.subActions.update({
      where: { id: item.id },
      data: {
        ...(title !== undefined ? { title } : {}),
        ...(finishDate !== undefined ? { finishDate } : {}),
        ...(isClientVisible !== undefined ? { isClientVisible } : {}),
        ...(completedByFormId !== undefined ? { completedByFormId } : {}),
      },
    });
    if (responsibleId !== undefined) {
      await tx.subActionUserResponsible.deleteMany({ where: { subActionId: item.id } });
      if (responsibleId) await tx.subActionUserResponsible.create({ data: { subActionId: item.id, userId: responsibleId } });
    }
  });
  return { subActionId: item.id };
}

/** Arquivo enviado num item (RF-8): vai para os arquivos do lead, ligado ao item. Quem vê o cliente pode anexar. */
export async function attachClientJourneyFile({
  org,
  userId,
  leadId,
  subActionId,
  file,
}: {
  org: OrgContext;
  userId: string;
  leadId: string;
  subActionId: string;
  file: { name: string; fileUrl: string; mimeType: string };
}) {
  await requireVisibleLead(org, userId, leadId);
  const item = await prisma.subActions.findFirst({
    where: { id: subActionId, action: { leadId, workspace: { organizationId: org.id } } },
    select: { id: true },
  });
  if (!item) throw new ORPCError("NOT_FOUND", { message: "Item não encontrado" });
  return prisma.leadFile.create({
    data: { leadId, subActionId: item.id, isFromJourneyItem: true, name: file.name, fileUrl: file.fileUrl, mimeType: file.mimeType, createdBy: userId },
    select: { id: true },
  });
}

/**
 * O que falta, para o link do cliente (RF-9). Só itens marcados como visíveis: nada de item interno,
 * conversa, responsável ou valor. Lead sem jornada devolve `null`.
 */
export async function getPublicClientJourney(publicToken: string) {
  const lead = await prisma.lead.findFirst({
    where: { publicToken },
    select: { id: true, tracking: { select: { organizationId: true } } },
  });
  if (!lead) return null;
  const { workspaceId } = await resolveLeadJourney({ organizationId: lead.tracking.organizationId, leadId: lead.id });
  if (!workspaceId) return null;
  const [labels, workspace, action] = await Promise.all([
    getOrgPanelLabels(lead.tracking.organizationId),
    prisma.workspace.findFirst({
      where: { id: workspaceId, organizationId: lead.tracking.organizationId },
      select: { columns: { orderBy: { order: "asc" }, select: { id: true, name: true } } },
    }),
    findActiveJourneyAction(lead.id, workspaceId),
  ]);
  if (!workspace || !action) return null;
  const groups = await prisma.subActionGroup.findMany({
    where: { actionId: action.id, subActions: { some: { isClientVisible: true } } },
    orderBy: { order: "asc" },
    select: {
      id: true,
      name: true,
      subActions: {
        where: { isClientVisible: true },
        orderBy: { order: "asc" },
        select: { id: true, title: true, isDone: true, finishDate: true, completedByFormId: true, completedByForm: { select: { published: true } } },
      },
    },
  });
  return {
    labels,
    stages: workspace.columns,
    currentStageId: action.columnId,
    groups: groups.map((group) => ({
      id: group.id,
      name: group.name,
      items: group.subActions.map((item) => ({
        id: item.id,
        title: item.title,
        isDone: item.isDone,
        finishDate: item.finishDate,
        // Formulário em rascunho não abre para o cliente.
        formId: !item.isDone && item.completedByForm?.published ? item.completedByFormId : null,
      })),
    })),
  };
}

/** Resposta de formulário do cliente conclui os itens ligados a esse formulário (RF-10). Roda depois do commit. */
export async function completeClientJourneyItemsByForm({ leadId, formId }: { leadId: string; formId: string }) {
  const items = await prisma.subActions.findMany({
    where: { completedByFormId: formId, isDone: false, action: { leadId, isArchived: false } },
    select: { id: true },
  });
  if (items.length === 0) return 0;
  const itemIds = items.map((item) => item.id);
  const { count } = await prisma.subActions.updateMany({ where: { id: { in: itemIds }, isDone: false }, data: { isDone: true } });
  for (const subActionId of itemIds) await notifyClientJourneyItemDone(subActionId);
  return count;
}
