import "server-only";
import { ORPCError } from "@orpc/server";
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import prisma from "@/lib/prisma";
import { logActivity } from "@/features/admin/lib/activity-logger";
import { hasActionCreatedWorkflow, sendWorkspaceWorkflowEvent } from "@/inngest/utils";
import { resolveActionAccess } from "@/features/actions/server/lib/can-edit-action";

// Jornada do cliente (spec 0193): o card do Workspace ligado ao lead é a etapa, e o checklist dele é o "o que falta".

export const DEFAULT_CLIENT_PANEL_LABEL = "Acompanhamento";
export const DEFAULT_JOURNEY_STAGE_LABEL = "Etapa";
const MANAGER_ROLES = new Set(["owner", "admin", "moderador"]);
const PANEL_ITEM_SELECT = {
  id: true,
  title: true,
  isDone: true,
  finishDate: true,
  isClientVisible: true,
  completedByFormId: true,
  responsibles: { select: { user: { select: { id: true, name: true, image: true } } } },
  files: { orderBy: { createdAt: "desc" }, take: 10, select: { id: true, name: true, fileUrl: true, mimeType: true } },
} satisfies Prisma.SubActionsSelect;
const RECENT_MESSAGES = 20;
const LISTED_DOCUMENTS = 5;

export const checklistTemplateItemSchema = z.object({
  title: z.string().trim().min(1).max(200),
  dueInDays: z.number().int().min(0).max(3650).nullable().optional(),
  responsibleId: z.string().nullable().optional(),
  isClientVisible: z.boolean().optional(),
  /** Formulário do Órbita Forms que, respondido pelo cliente, conclui o item (RF-10). */
  formId: z.string().nullable().optional(),
});
export const checklistTemplateSchema = z.array(checklistTemplateItemSchema).max(60);
export type ChecklistTemplateItem = z.infer<typeof checklistTemplateItemSchema>;

export function parseChecklistTemplate(value: unknown): ChecklistTemplateItem[] {
  const parsed = checklistTemplateSchema.safeParse(value);
  return parsed.success ? parsed.data : [];
}

interface OrgContext {
  id: string;
  members: unknown;
}

interface PanelActor {
  id: string;
  name: string;
  email: string;
  image?: string | null;
}

function isOrgManager(org: OrgContext, userId: string): boolean {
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
      tracking: { select: { id: true, journeyWorkspaceId: true } },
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
 * Cria o bloco da etapa atual com os itens do modelo, uma vez por etapa (RF-4).
 * Idempotente: o índice único (card, etapa) recusa o segundo bloco, mesmo com dois pedidos ao mesmo tempo.
 */
export async function ensureStageChecklist(actionId: string): Promise<boolean> {
  const action = await prisma.action.findUnique({
    where: { id: actionId },
    select: { id: true, workspaceId: true, leadId: true, column: { select: { id: true, name: true, checklistTemplate: true } } },
  });
  // Só o card de um cliente vira jornada: tarefas comuns do quadro não ganham itens.
  if (!action?.column || !action.leadId) return false;
  const items = parseChecklistTemplate(action.column.checklistTemplate);
  if (items.length === 0) return false;
  const existing = await prisma.subActionGroup.findFirst({
    where: { actionId, stageColumnId: action.column.id },
    select: { id: true },
  });
  if (existing) return false;

  const responsibleIds = [...new Set(items.map((item) => item.responsibleId).filter((id): id is string => !!id))];
  const workspaceMembers = responsibleIds.length
    ? await prisma.workspaceMember.findMany({ where: { workspaceId: action.workspaceId, userId: { in: responsibleIds } }, select: { userId: true } })
    : [];
  const allowedResponsibles = new Set(workspaceMembers.map((member) => member.userId));
  const formIds = [...new Set(items.map((item) => item.formId).filter((id): id is string => !!id))];
  const workspace = formIds.length ? await prisma.workspace.findUnique({ where: { id: action.workspaceId }, select: { organizationId: true } }) : null;
  const orgForms = workspace
    ? await prisma.form.findMany({ where: { id: { in: formIds }, organizationId: workspace.organizationId }, select: { id: true } })
    : [];
  const allowedForms = new Set(orgForms.map((form) => form.id));
  const now = Date.now();

  try {
    await prisma.$transaction(async (tx) => {
      const lastGroup = await tx.subActionGroup.findFirst({ where: { actionId }, orderBy: { order: "desc" }, select: { order: true } });
      const group = await tx.subActionGroup.create({
        data: { actionId, name: action.column!.name, stageColumnId: action.column!.id, order: (lastGroup?.order ?? -1) + 1 },
        select: { id: true },
      });
      for (const [index, item] of items.entries()) {
        await tx.subActions.create({
          data: {
            actionId,
            groupId: group.id,
            title: item.title,
            order: index,
            finishDate: item.dueInDays != null ? new Date(now + item.dueInDays * 24 * 60 * 60 * 1000) : null,
            isClientVisible: item.isClientVisible ?? false,
            completedByFormId: item.formId && allowedForms.has(item.formId) ? item.formId : null,
            ...(item.responsibleId && allowedResponsibles.has(item.responsibleId)
              ? { responsibles: { create: [{ userId: item.responsibleId }] } }
              : {}),
          },
        });
      }
    });
    return true;
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return false;
    throw error;
  }
}

/** Efeito colateral de mover card: não pode derrubar o movimento já gravado. */
export async function ensureStageChecklistSafely(actionId: string) {
  try {
    await ensureStageChecklist(actionId);
  } catch (error) {
    console.error("[client-journey] falha ao montar o checklist da etapa", { actionId, error });
  }
}

/** Cria o card da jornada na primeira etapa (RF-3). Dois cliques ao mesmo tempo criam um card só (CA-2). */
export async function startClientJourney({ org, actor, leadId }: { org: OrgContext; actor: PanelActor; leadId: string }) {
  const lead = await requireVisibleLead(org, actor.id, leadId);
  const workspaceId = lead.tracking.journeyWorkspaceId;
  if (!workspaceId) throw new ORPCError("BAD_REQUEST", { message: "Este funil ainda não tem um quadro de acompanhamento." });

  const result = await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`client-journey:${leadId}:${workspaceId}`}))`;
    const existing = await tx.action.findFirst({ where: { leadId, workspaceId, isArchived: false }, select: { id: true } });
    if (existing) return { actionId: existing.id, isNew: false };
    const firstColumn = await tx.workspaceColumn.findFirst({ where: { workspaceId }, orderBy: { order: "asc" }, select: { id: true } });
    if (!firstColumn) throw new ORPCError("BAD_REQUEST", { message: "O quadro de acompanhamento não tem etapas (colunas)." });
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
    await ensureStageChecklistSafely(result.actionId);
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

/** Tudo do painel em consultas fixas (RNF-1). Valores só para quem pode ver produtos do lead (RF-12). */
export async function getClientPanel({ org, userId, leadId, canSeeValues }: { org: OrgContext; userId: string; leadId: string; canSeeValues: boolean }) {
  const lead = await requireVisibleLead(org, userId, leadId);
  const workspaceId = lead.tracking.journeyWorkspaceId;
  const now = new Date();

  const [labels, workspace, action, appointments, lastOutcome, contracts, proposals] = await Promise.all([
    getOrgPanelLabels(org.id),
    workspaceId
      ? prisma.workspace.findFirst({
          where: { id: workspaceId, organizationId: org.id },
          select: { id: true, name: true, columns: { orderBy: { order: "asc" }, select: { id: true, name: true, color: true } } },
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
    if (action.columnId) await ensureStageChecklistSafely(action.id);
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
    journey = {
      actionId: action.id,
      workspaceId: action.workspaceId,
      currentStageId: action.columnId,
      groups: looseItems.length > 0 ? [{ id: "loose", name: "Outros itens", stageColumnId: null, subActions: looseItems }, ...groups] : groups,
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
    board: workspace ? { id: workspace.id, name: workspace.name, stages: workspace.columns } : null,
    journey,
    appointments,
    lastOutcome,
    contracts: contracts.map((contract) => ({ ...contract, value: canSeeValues ? Number(contract.value) : null })),
    proposals,
  };
}

const JOURNEY_LIST_LIMIT = 150;
const SEARCH_EXTRA_LEADS = 20;

export interface ClientJourneyListItem {
  leadId: string;
  name: string;
  phone: string | null;
  stageName: string | null;
  hasJourney: boolean;
  pendingCount: number;
  overdueCount: number;
  nextAppointmentAt: Date | null;
}

/**
 * Lista da tela "Acompanhamento" (spec 0193, aditivo de 23/12): busca rápida para o celular.
 * Ordem: item vencido, atendimento hoje, depois os mais recentes. Consultas fixas, nada por cliente.
 */
export async function listClientJourneys({ org, userId, search }: { org: OrgContext; userId: string; search: string }) {
  const trackingWhere = {
    organizationId: org.id,
    journeyWorkspaceId: { not: null },
    ...(isOrgManager(org, userId) ? {} : { participants: { some: { userId } } }),
  };
  const trackings = await prisma.tracking.findMany({ where: trackingWhere, select: { id: true, journeyWorkspaceId: true } });
  const workspaceIds = [...new Set(trackings.map((tracking) => tracking.journeyWorkspaceId!))];
  if (workspaceIds.length === 0) return { items: [] as ClientJourneyListItem[], hasBoard: false };

  const term = search.trim();
  const digits = term.replace(/\D/g, "");
  const leadSearch = term
    ? { OR: [{ name: { contains: term, mode: "insensitive" as const } }, ...(digits.length >= 3 ? [{ phone: { contains: digits } }] : [])] }
    : {};
  const now = new Date();

  const actions = await prisma.action.findMany({
    where: { workspaceId: { in: workspaceIds }, isArchived: false, leadId: { not: null }, lead: { tracking: trackingWhere, ...leadSearch } },
    orderBy: { createdAt: "desc" },
    take: JOURNEY_LIST_LIMIT,
    select: {
      leadId: true,
      column: { select: { name: true } },
      lead: { select: { id: true, name: true, phone: true } },
      subActions: { where: { isDone: false }, select: { finishDate: true } },
    },
  });

  const journeyLeadIds = new Set(actions.map((action) => action.leadId!));
  const extraLeads = term
    ? await prisma.lead.findMany({
        where: { tracking: trackingWhere, id: { notIn: [...journeyLeadIds] }, isArchived: false, ...leadSearch },
        orderBy: { updatedAt: "desc" },
        take: SEARCH_EXTRA_LEADS,
        select: { id: true, name: true, phone: true },
      })
    : [];

  const allLeadIds = [...journeyLeadIds, ...extraLeads.map((lead) => lead.id)];
  const startOfToday = new Date(now);
  startOfToday.setHours(0, 0, 0, 0);
  const appointments = allLeadIds.length
    ? await prisma.appointment.findMany({
        where: { leadId: { in: allLeadIds }, agenda: { organizationId: org.id }, startsAt: { gte: startOfToday }, status: { notIn: ["CANCELLED", "NO_SHOW"] } },
        orderBy: { startsAt: "asc" },
        select: { leadId: true, startsAt: true },
      })
    : [];
  const nextAppointmentByLead = new Map<string, Date>();
  for (const appointment of appointments) {
    if (appointment.leadId && !nextAppointmentByLead.has(appointment.leadId)) nextAppointmentByLead.set(appointment.leadId, appointment.startsAt);
  }

  const items: ClientJourneyListItem[] = [
    ...actions.map((action) => ({
      leadId: action.lead!.id,
      name: action.lead!.name,
      phone: action.lead!.phone,
      stageName: action.column?.name ?? null,
      hasJourney: true,
      pendingCount: action.subActions.length,
      overdueCount: action.subActions.filter((item) => item.finishDate && item.finishDate < now).length,
      nextAppointmentAt: nextAppointmentByLead.get(action.lead!.id) ?? null,
    })),
    ...extraLeads.map((lead) => ({
      leadId: lead.id,
      name: lead.name,
      phone: lead.phone,
      stageName: null,
      hasJourney: false,
      pendingCount: 0,
      overdueCount: 0,
      nextAppointmentAt: nextAppointmentByLead.get(lead.id) ?? null,
    })),
  ];
  const endOfToday = new Date(startOfToday.getTime() + 24 * 60 * 60 * 1000);
  const priority = (item: ClientJourneyListItem) =>
    item.overdueCount > 0 ? 0 : item.nextAppointmentAt && item.nextAppointmentAt < endOfToday ? 1 : item.hasJourney ? 2 : 3;
  // Ordenação estável: dentro de cada grupo continua a ordem de criação.
  items.sort((first, second) => priority(first) - priority(second));
  return { items, hasBoard: true };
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

const DASHBOARD_CARD_LIMIT = 3000;

export interface JourneyDashboardFilters {
  /** Prazo dos itens dentro do período (inclusive). */
  from?: Date | null;
  to?: Date | null;
  /** Etiquetas do cliente (lead). */
  tagIds?: string[];
  /** Participante do card ou responsável por algum item. */
  userIds?: string[];
}

/**
 * Visão geral da jornada (spec 0193, RF-15): por quadro e por etapa, quantos clientes estão nela e quantos
 * itens daquela etapa estão feitos, abertos e vencidos. Gestor vê tudo; os demais, só os cards em que participam
 * ou têm item. Duas consultas de dados, contas feitas em memória sobre no máximo DASHBOARD_CARD_LIMIT cards.
 */
export async function getJourneyDashboard({ org, userId, filters }: { org: OrgContext; userId: string; filters: JourneyDashboardFilters }) {
  const isManager = isOrgManager(org, userId);
  const trackingWhere = { organizationId: org.id, journeyWorkspaceId: { not: null }, ...(isManager ? {} : { participants: { some: { userId } } }) };
  const trackings = await prisma.tracking.findMany({ where: trackingWhere, select: { id: true, journeyWorkspaceId: true } });
  const workspaceIds = [...new Set(trackings.map((tracking) => tracking.journeyWorkspaceId!))];
  if (workspaceIds.length === 0) return { boards: [], tags: [], people: [], isTruncated: false };

  const itemDateFilter =
    filters.from || filters.to ? { finishDate: { ...(filters.from ? { gte: filters.from } : {}), ...(filters.to ? { lte: filters.to } : {}) } } : {};
  const visibilityFilter = isManager
    ? {}
    : { OR: [{ participants: { some: { userId } } }, { subActions: { some: { responsibles: { some: { userId } } } } }] };
  const peopleFilter = filters.userIds?.length
    ? {
        OR: [
          { participants: { some: { userId: { in: filters.userIds } } } },
          { subActions: { some: { responsibles: { some: { userId: { in: filters.userIds } } } } } },
        ],
      }
    : {};

  const [workspaces, cards, tags, people] = await Promise.all([
    prisma.workspace.findMany({
      where: { id: { in: workspaceIds }, organizationId: org.id },
      select: { id: true, name: true, columns: { orderBy: { order: "asc" }, select: { id: true, name: true, color: true } } },
    }),
    prisma.action.findMany({
      where: {
        workspaceId: { in: workspaceIds },
        isArchived: false,
        leadId: { not: null },
        lead: { tracking: trackingWhere, ...(filters.tagIds?.length ? { leadTags: { some: { tagId: { in: filters.tagIds } } } } : {}) },
        AND: [visibilityFilter, peopleFilter],
      },
      take: DASHBOARD_CARD_LIMIT,
      select: {
        workspaceId: true,
        columnId: true,
        subActions: {
          where: {
            ...itemDateFilter,
            ...(filters.userIds?.length ? { responsibles: { some: { userId: { in: filters.userIds } } } } : {}),
          },
          select: { isDone: true, finishDate: true, group: { select: { stageColumnId: true } } },
        },
      },
    }),
    prisma.tag.findMany({
      where: { organizationId: org.id, archivedAt: null, OR: [{ trackingId: null }, { trackingId: { in: trackings.map((tracking) => tracking.id) } }] },
      orderBy: { name: "asc" },
      take: 200,
      select: { id: true, name: true, color: true },
    }),
    prisma.workspaceMember.findMany({
      where: { workspaceId: { in: workspaceIds } },
      distinct: ["userId"],
      select: { user: { select: { id: true, name: true } } },
    }),
  ]);

  const now = new Date();
  const hasDateFilter = !!(filters.from || filters.to);
  const boards = workspaces.map((workspace) => {
    const stages = new Map(
      workspace.columns.map((column) => [column.id, { id: column.id, name: column.name, color: column.color, clients: 0, done: 0, open: 0, overdue: 0 }]),
    );
    let clients = 0;
    for (const card of cards) {
      if (card.workspaceId !== workspace.id) continue;
      // Com período, só conta o cliente que tem item com prazo no período.
      if (hasDateFilter && card.subActions.length === 0) continue;
      clients += 1;
      if (card.columnId) {
        const current = stages.get(card.columnId);
        if (current) current.clients += 1;
      }
      for (const item of card.subActions) {
        const stage = stages.get(item.group?.stageColumnId ?? card.columnId ?? "");
        if (!stage) continue;
        if (item.isDone) stage.done += 1;
        else {
          stage.open += 1;
          if (item.finishDate && item.finishDate < now) stage.overdue += 1;
        }
      }
    }
    return { id: workspace.id, name: workspace.name, clients, stages: [...stages.values()] };
  });

  return {
    boards,
    tags,
    people: people.map((member) => member.user),
    isTruncated: cards.length >= DASHBOARD_CARD_LIMIT,
  };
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
    data: { leadId, subActionId: item.id, name: file.name, fileUrl: file.fileUrl, mimeType: file.mimeType, createdBy: userId },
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
    select: { id: true, tracking: { select: { organizationId: true, journeyWorkspaceId: true } } },
  });
  const workspaceId = lead?.tracking.journeyWorkspaceId;
  if (!lead || !workspaceId) return null;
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
        select: { id: true, title: true, isDone: true, finishDate: true, completedByFormId: true },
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
        formId: item.isDone ? null : item.completedByFormId,
      })),
    })),
  };
}

/** Resposta de formulário do cliente conclui os itens ligados a esse formulário (RF-10). Roda depois do commit. */
export async function completeClientJourneyItemsByForm({ leadId, formId }: { leadId: string; formId: string }) {
  const { count } = await prisma.subActions.updateMany({
    where: { completedByFormId: formId, isDone: false, action: { leadId, isArchived: false } },
    data: { isDone: true },
  });
  return count;
}
