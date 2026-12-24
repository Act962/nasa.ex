import "server-only";
import { ORPCError } from "@orpc/server";
import type { Prisma } from "@/generated/prisma/client";
import prisma from "@/lib/prisma";
import { getOrgPanelLabels, isOrgManager, type OrgContext } from "./client-journey";

// Telas "Acompanhamento": Início (todas as jornadas) e uma jornada (spec 0193, RF-15 e RF-21).

const ATTENTION_LIMIT = 5;
const RECENT_LIMIT = 5;
const PAGE_SIZE = 20;
/** A ordem por urgência é feita em memória, só com id e prazos: acima disso, os mais antigos ficam de fora. */
const SORTABLE_CARD_LIMIT = 5000;
const SEARCH_LIMIT = 20;

/** Clientes que a pessoa enxerga: gestor, todos; os demais, os dos funis de que participam. */
function visibleLeadWhere(org: OrgContext, userId: string): Prisma.LeadWhereInput {
  return { tracking: { organizationId: org.id, ...(isOrgManager(org, userId) ? {} : { participants: { some: { userId } } }) } };
}

/** Cards contados nas telas: gestor vê todos; os demais, só aqueles em que participam ou têm item. */
function visibleCardWhere(org: OrgContext, userId: string): Prisma.ActionWhereInput {
  return {
    isArchived: false,
    workspace: { organizationId: org.id, isClientJourney: true, isArchived: false },
    lead: visibleLeadWhere(org, userId),
    ...(isOrgManager(org, userId)
      ? {}
      : { OR: [{ participants: { some: { userId } } }, { subActions: { some: { responsibles: { some: { userId } } } } }] }),
  };
}

const overdueWhere = (now: Date): Prisma.ActionWhereInput => ({ subActions: { some: { isDone: false, finishDate: { lt: now } } } });

const CARD_ROW_SELECT = {
  id: true,
  createdAt: true,
  workspaceId: true,
  columnId: true,
  workspace: { select: { name: true } },
  column: { select: { name: true } },
  lead: { select: { id: true, name: true } },
  subActions: { select: { title: true, isDone: true, finishDate: true, order: true, group: { select: { order: true } } } },
} satisfies Prisma.ActionSelect;
type CardRow = Prisma.ActionGetPayload<{ select: typeof CARD_ROW_SELECT }>;

function toJourneyRow(card: CardRow, now: Date) {
  // Próximo item: o de prazo mais próximo; sem prazo, o primeiro na ordem do checklist.
  const pending = card.subActions
    .filter((item) => !item.isDone)
    .sort(
      (first, second) =>
        (first.finishDate?.getTime() ?? Infinity) - (second.finishDate?.getTime() ?? Infinity) ||
        (first.group?.order ?? 0) - (second.group?.order ?? 0) ||
        first.order - second.order,
    );
  const nextItem = pending[0] ?? null;
  return {
    actionId: card.id,
    addedAt: card.createdAt,
    leadId: card.lead!.id,
    name: card.lead!.name,
    workspaceId: card.workspaceId,
    boardName: card.workspace.name,
    stageName: card.column?.name ?? null,
    done: card.subActions.length - pending.length,
    total: card.subActions.length,
    nextItem: nextItem ? { title: nextItem.title, finishDate: nextItem.finishDate } : null,
    isOverdue: !!nextItem?.finishDate && nextItem.finishDate < now,
  };
}
export type ClientJourneyRow = ReturnType<typeof toJourneyRow>;

/** Atrasados primeiro (o mais antigo no topo), depois pelo prazo mais próximo; sem prazo no fim. */
function byUrgency(first: ClientJourneyRow, second: ClientJourneyRow) {
  const dueTime = (row: ClientJourneyRow) => row.nextItem?.finishDate?.getTime() ?? Infinity;
  const difference = dueTime(first) - dueTime(second);
  return Number.isNaN(difference) ? 0 : difference;
}

/** Os cards com o item vencido há mais tempo, escolhidos no banco antes do limite. */
async function findAttentionCards(cardWhere: Prisma.ActionWhereInput, now: Date) {
  const mostOverdue = await prisma.subActions.groupBy({
    by: ["actionId"],
    where: { isDone: false, finishDate: { lt: now }, action: cardWhere },
    _min: { finishDate: true },
    orderBy: { _min: { finishDate: "asc" } },
    take: ATTENTION_LIMIT,
  });
  return prisma.action.findMany({ where: { id: { in: mostOverdue.map((overdue) => overdue.actionId) } }, select: CARD_ROW_SELECT });
}

export async function getJourneyHome({ org, userId }: { org: OrgContext; userId: string }) {
  const now = new Date();
  const cardWhere = visibleCardWhere(org, userId);
  const [labels, workspaces, stageCounts, overdueCounts, attentionCards, recentCards] = await Promise.all([
    getOrgPanelLabels(org.id),
    prisma.workspace.findMany({
      where: { organizationId: org.id, isClientJourney: true, isArchived: false },
      orderBy: { createdAt: "asc" },
      select: { id: true, name: true, columns: { orderBy: { order: "asc" }, select: { id: true, name: true } } },
    }),
    prisma.action.groupBy({ by: ["workspaceId", "columnId"], where: cardWhere, _count: { _all: true } }),
    prisma.action.groupBy({ by: ["workspaceId"], where: { AND: [cardWhere, overdueWhere(now)] }, _count: { _all: true } }),
    findAttentionCards(cardWhere, now),
    prisma.action.findMany({ where: cardWhere, orderBy: { createdAt: "desc" }, take: RECENT_LIMIT, select: CARD_ROW_SELECT }),
  ]);
  return {
    labels,
    canConfigure: isOrgManager(org, userId),
    recent: recentCards.map((card) => toJourneyRow(card, now)),
    attention: attentionCards.map((card) => toJourneyRow(card, now)).sort(byUrgency),
    overdueTotal: overdueCounts.reduce((sum, count) => sum + count._count._all, 0),
    boards: workspaces.map((workspace) => {
      const counts = stageCounts.filter((count) => count.workspaceId === workspace.id);
      return {
        id: workspace.id,
        name: workspace.name,
        clientCount: counts.reduce((sum, count) => sum + count._count._all, 0),
        overdueCount: overdueCounts.find((count) => count.workspaceId === workspace.id)?._count._all ?? 0,
        stages: workspace.columns.map((column) => ({
          id: column.id,
          name: column.name,
          clientCount: counts.find((count) => count.columnId === column.id)?._count._all ?? 0,
        })),
      };
    }),
  };
}

export interface JourneyBoardFilters {
  search?: string;
  stageId?: string | null;
  /** Prazo de itens ainda abertos, dentro do período (inclusive). */
  from?: Date | null;
  to?: Date | null;
  tagIds?: string[];
  /** Participante do card ou responsável por algum item. */
  userIds?: string[];
  page?: number;
}

function leadSearchWhere(search: string): Prisma.LeadWhereInput {
  const term = search.trim();
  if (!term) return {};
  const digits = term.replace(/\D/g, "");
  return { OR: [{ name: { contains: term, mode: "insensitive" } }, ...(digits.length >= 3 ? [{ phone: { contains: digits } }] : [])] };
}

export async function getJourneyBoard({
  org,
  userId,
  workspaceId,
  filters,
}: {
  org: OrgContext;
  userId: string;
  workspaceId: string;
  filters: JourneyBoardFilters;
}) {
  const board = await prisma.workspace.findFirst({
    where: { id: workspaceId, organizationId: org.id, isClientJourney: true, isArchived: false },
    select: { id: true, name: true, columns: { orderBy: { order: "asc" }, select: { id: true, name: true } } },
  });
  if (!board) throw new ORPCError("NOT_FOUND", { message: "Jornada não encontrada." });

  const now = new Date();
  // As abas contam o que os filtros deixam, menos a própria etapa: senão as outras zerariam.
  const filteredWhere: Prisma.ActionWhereInput = {
    AND: [
      visibleCardWhere(org, userId),
      { workspaceId: board.id },
      { lead: leadSearchWhere(filters.search ?? "") },
      filters.tagIds?.length ? { lead: { leadTags: { some: { tagId: { in: filters.tagIds } } } } } : {},
      filters.userIds?.length
        ? {
            OR: [
              { participants: { some: { userId: { in: filters.userIds } } } },
              { subActions: { some: { responsibles: { some: { userId: { in: filters.userIds } } } } } },
            ],
          }
        : {},
      filters.from || filters.to
        ? { subActions: { some: { isDone: false, finishDate: { ...(filters.from ? { gte: filters.from } : {}), ...(filters.to ? { lte: filters.to } : {}) } } } }
        : {},
    ],
  };
  const [labels, stageCounts, sortableCards, tags, members] = await Promise.all([
    getOrgPanelLabels(org.id),
    prisma.action.groupBy({ by: ["columnId"], where: filteredWhere, _count: { _all: true } }),
    prisma.action.findMany({
      where: filters.stageId ? { AND: [filteredWhere, { columnId: filters.stageId }] } : filteredWhere,
      orderBy: { createdAt: "desc" },
      take: SORTABLE_CARD_LIMIT,
      select: { id: true, subActions: { where: { isDone: false, finishDate: { not: null } }, orderBy: { finishDate: "asc" }, take: 1, select: { finishDate: true } } },
    }),
    prisma.tag.findMany({
      where: { organizationId: org.id, archivedAt: null },
      orderBy: { name: "asc" },
      take: 200,
      select: { id: true, name: true, color: true },
    }),
    prisma.workspaceMember.findMany({ where: { workspaceId: board.id }, select: { user: { select: { id: true, name: true } } } }),
  ]);
  // Prazo mais próximo primeiro (os vencidos no topo); sem prazo no fim, do mais recente ao mais antigo.
  const dueTime = (card: (typeof sortableCards)[number]) => card.subActions[0]?.finishDate?.getTime() ?? Number.MAX_SAFE_INTEGER;
  sortableCards.sort((first, second) => dueTime(first) - dueTime(second));
  const pageCount = Math.max(1, Math.ceil(sortableCards.length / PAGE_SIZE));
  const page = Math.min(Math.max(1, filters.page ?? 1), pageCount);
  const pageIds = sortableCards.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE).map((card) => card.id);
  const cards = pageIds.length ? await prisma.action.findMany({ where: { id: { in: pageIds } }, select: CARD_ROW_SELECT }) : [];
  const cardById = new Map(cards.map((card) => [card.id, card]));

  return {
    id: board.id,
    name: board.name,
    labels,
    canConfigure: isOrgManager(org, userId),
    clientCount: stageCounts.reduce((sum, count) => sum + count._count._all, 0),
    stages: board.columns.map((column) => ({
      ...column,
      clientCount: stageCounts.find((count) => count.columnId === column.id)?._count._all ?? 0,
    })),
    rows: pageIds.flatMap((id) => {
      const card = cardById.get(id);
      return card ? [toJourneyRow(card, now)] : [];
    }),
    page,
    pageCount,
    pageSize: PAGE_SIZE,
    rowCount: sortableCards.length,
    tags,
    people: members.map((member) => member.user),
  };
}

/** Busca por nome ou telefone entre todos os clientes que a pessoa enxerga, com as jornadas de cada um. */
export async function searchJourneyLeads({ org, userId, search }: { org: OrgContext; userId: string; search: string }) {
  if (!search.trim()) return { leads: [] };
  const leads = await prisma.lead.findMany({
    where: { AND: [visibleLeadWhere(org, userId), leadSearchWhere(search), { isArchived: false }] },
    orderBy: { updatedAt: "desc" },
    take: SEARCH_LIMIT,
    select: {
      id: true,
      name: true,
      phone: true,
      tracking: { select: { name: true } },
      actions: {
        where: { isArchived: false, workspace: { organizationId: org.id, isClientJourney: true, isArchived: false } },
        orderBy: { createdAt: "desc" },
        select: { workspaceId: true, workspace: { select: { name: true } }, column: { select: { name: true } } },
      },
    },
  });
  return {
    leads: leads.map((lead) => ({
      id: lead.id,
      name: lead.name,
      phone: lead.phone,
      trackingName: lead.tracking.name,
      journeys: lead.actions.map((action) => ({
        workspaceId: action.workspaceId,
        boardName: action.workspace.name,
        stageName: action.column?.name ?? null,
      })),
    })),
  };
}
