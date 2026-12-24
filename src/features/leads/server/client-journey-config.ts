import "server-only";
import { randomUUID } from "node:crypto";
import { ORPCError } from "@orpc/server";
import prisma from "@/lib/prisma";
import { createWorkspaceColumnRecord, createWorkspaceRecord } from "@/features/workspace/server/lib/workspace-commands";
import { type ChecklistTemplateItem, parseChecklistTemplate, parseStageItems } from "../lib/client-journey-template";
import { getOrgPanelLabels, type OrgContext } from "./client-journey";

// Tela "Configurar acompanhamento" (spec 0193, RF-16 e RF-17). As rotas conferem se quem chama é gestor da empresa.

const DEFAULT_STAGES = ["Início", "Em andamento", "Concluído"];

async function requireJourneyBoard(organizationId: string, workspaceId: string) {
  const board = await prisma.workspace.findFirst({
    where: { id: workspaceId, organizationId, isClientJourney: true, isArchived: false },
    select: { id: true, name: true, journeySenderTrackingId: true },
  });
  if (!board) throw new ORPCError("NOT_FOUND", { message: "Jornada não encontrada." });
  return board;
}

async function requireJourneyStage(organizationId: string, stageId: string) {
  const stage = await prisma.workspaceColumn.findFirst({
    where: { id: stageId, workspace: { organizationId, isClientJourney: true, isArchived: false } },
    select: { id: true, workspaceId: true, _count: { select: { actions: true } } },
  });
  if (!stage) throw new ORPCError("NOT_FOUND", { message: "Etapa não encontrada." });
  return stage;
}

/** O id liga o item do card à mensagem (D-8): nunca pode faltar nem repetir. */
function withItemIds(items: ChecklistTemplateItem[]): ChecklistTemplateItem[] {
  const usedIds = new Set<string>();
  return items.map((item) => {
    const id = item.id && !usedIds.has(item.id) ? item.id : randomUUID();
    usedIds.add(id);
    return { ...item, id };
  });
}

export async function getJourneyConfig({ org, workspaceId }: { org: OrgContext; workspaceId: string }) {
  await requireJourneyBoard(org.id, workspaceId);
  const [labels, workspace, trackings] = await Promise.all([
    getOrgPanelLabels(org.id),
    prisma.workspace.findUniqueOrThrow({
      where: { id: workspaceId },
      select: {
        id: true,
        name: true,
        journeySenderTrackingId: true,
        columns: {
          orderBy: { order: "asc" },
          select: { id: true, name: true, checklistTemplate: true, _count: { select: { actions: { where: { isArchived: false } } } } },
        },
        members: { select: { user: { select: { id: true, name: true } } } },
      },
    }),
    prisma.tracking.findMany({
      where: { organizationId: org.id },
      orderBy: { name: "asc" },
      select: { id: true, name: true, whatsappInstance: { select: { provider: true, phoneNumber: true, metaBusinessAccountId: true } } },
    }),
  ]);
  return {
    labels,
    board: {
      id: workspace.id,
      name: workspace.name,
      senderTrackingId: workspace.journeySenderTrackingId,
      members: workspace.members.map((member) => member.user),
      stages: workspace.columns.map((column) => ({
        id: column.id,
        name: column.name,
        clientCount: column._count.actions,
        items: parseStageItems(column),
      })),
    },
    trackings: trackings.map((tracking) => ({
      id: tracking.id,
      name: tracking.name,
      hasNumber: tracking.whatsappInstance !== null,
      phoneNumber: tracking.whatsappInstance?.phoneNumber ?? null,
      // Modelo aprovado só existe na API oficial, e é da conta da Meta do número.
      isOfficial: tracking.whatsappInstance?.provider === "META_CLOUD",
      wabaId: tracking.whatsappInstance?.metaBusinessAccountId ?? null,
    })),
  };
}

/** O que dá para usar de ponto de partida numa jornada nova (RF-16). */
export async function getNewJourneyOptions(org: OrgContext) {
  const workspaces = await prisma.workspace.findMany({
    where: { organizationId: org.id, isArchived: false, isTemplate: false },
    orderBy: { name: "asc" },
    select: { id: true, name: true, isClientJourney: true },
  });
  const toOption = ({ id, name }: { id: string; name: string }) => ({ id, name });
  return {
    journeys: workspaces.filter((workspace) => workspace.isClientJourney).map(toOption),
    otherWorkspaces: workspaces.filter((workspace) => !workspace.isClientJourney).map(toOption),
  };
}

async function assertOrgForms(organizationId: string, items: ChecklistTemplateItem[]) {
  const formIds = [...new Set(items.flatMap((item) => (item.formId ? [item.formId] : [])))];
  if (formIds.length === 0) return;
  const formCount = await prisma.form.count({ where: { id: { in: formIds }, organizationId } });
  if (formCount !== formIds.length) throw new ORPCError("BAD_REQUEST", { message: "Formulário não encontrado." });
}

/** Cria do zero (com as etapas padrão ou as recebidas prontas) ou a partir de uma jornada existente. */
export async function createJourneyBoard({
  org,
  userId,
  name,
  copyFromId,
  stages,
}: {
  org: OrgContext;
  userId: string;
  name: string;
  copyFromId?: string | null;
  stages?: { name: string; items: ChecklistTemplateItem[] }[];
}) {
  const source = copyFromId ? await requireJourneyBoard(org.id, copyFromId) : null;
  const sourceColumns = source
    ? await prisma.workspaceColumn.findMany({
        where: { workspaceId: source.id },
        orderBy: { order: "asc" },
        select: { name: true, color: true, checklistTemplate: true },
      })
    : [];
  if (stages) await assertOrgForms(org.id, stages.flatMap((stage) => stage.items));
  const newStages = stages?.length ? stages : DEFAULT_STAGES.map((stageName) => ({ name: stageName, items: [] }));
  const workspace = await createWorkspaceRecord({
    organizationId: org.id,
    userId,
    name,
    isClientJourney: true,
    journeySenderTrackingId: source?.journeySenderTrackingId,
    columns: source
      ? sourceColumns.map((column) => ({
          name: column.name,
          color: column.color ?? undefined,
          // Todos os membros da empresa entram no quadro novo, então os responsáveis continuam valendo.
          checklistTemplate: withItemIds(parseChecklistTemplate(column.checklistTemplate).map((item) => ({ ...item, id: undefined }))),
        }))
      : newStages.map((stage) => ({ name: stage.name, checklistTemplate: withItemIds(stage.items) })),
  });
  return { workspaceId: workspace.id };
}

/** Marca um quadro como jornada, ou desmarca (o quadro, os cards e os itens continuam no Workspace). */
export async function setBoardAsJourney({ org, workspaceId, isClientJourney }: { org: OrgContext; workspaceId: string; isClientJourney: boolean }) {
  const { count } = await prisma.workspace.updateMany({ where: { id: workspaceId, organizationId: org.id, isArchived: false }, data: { isClientJourney } });
  if (count === 0) throw new ORPCError("NOT_FOUND", { message: "Quadro não encontrado." });
  return { workspaceId };
}

/** Nome da jornada e tracking que envia as mensagens (nulo = o da conversa do cliente). */
export async function updateJourneyBoard({
  org,
  workspaceId,
  name,
  senderTrackingId,
}: {
  org: OrgContext;
  workspaceId: string;
  name?: string;
  senderTrackingId?: string | null;
}) {
  const board = await requireJourneyBoard(org.id, workspaceId);
  if (senderTrackingId) {
    const tracking = await prisma.tracking.findFirst({
      where: { id: senderTrackingId, organizationId: org.id, whatsappInstance: { isNot: null } },
      select: { id: true },
    });
    if (!tracking) throw new ORPCError("BAD_REQUEST", { message: "Esse tracking não tem número de WhatsApp conectado." });
  }
  await prisma.workspace.update({
    where: { id: board.id },
    data: { ...(name !== undefined ? { name } : {}), ...(senderTrackingId !== undefined ? { journeySenderTrackingId: senderTrackingId } : {}) },
  });
  return { workspaceId: board.id };
}

export async function addJourneyStage({ org, workspaceId, name }: { org: OrgContext; workspaceId: string; name: string }) {
  const board = await requireJourneyBoard(org.id, workspaceId);
  const stage = await createWorkspaceColumnRecord({ workspaceId: board.id, name });
  return { stageId: stage.id };
}

/**
 * `items` leva também a lista que a pessoa (ou a IA) leu: se a etapa mudou desde então, recusa em vez de apagar o que
 * outra edição gravou.
 */
export async function saveJourneyStage({
  org,
  stageId,
  name,
  items,
}: {
  org: OrgContext;
  stageId: string;
  name?: string;
  items?: { previous: ChecklistTemplateItem[]; next: ChecklistTemplateItem[] };
}) {
  const stage = await requireJourneyStage(org.id, stageId);
  if (items) await assertOrgForms(org.id, items.next);
  await prisma.$transaction(async (tx) => {
    if (items) {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`journey-stage:${stage.id}`}))`;
      const current = await tx.workspaceColumn.findUniqueOrThrow({ where: { id: stage.id }, select: { id: true, checklistTemplate: true } });
      // Os dois lados passam pelo mesmo schema: a ordem dos campos não conta como diferença.
      const toComparable = (value: unknown) => JSON.stringify(parseChecklistTemplate(value));
      if (toComparable(parseStageItems(current)) !== toComparable(items.previous)) {
        throw new ORPCError("CONFLICT", { message: "Esta etapa acabou de ser alterada por outra pessoa. Confira os itens e tente de novo." });
      }
    }
    await tx.workspaceColumn.update({
      where: { id: stage.id },
      data: { ...(name !== undefined ? { name } : {}), ...(items ? { checklistTemplate: withItemIds(items.next) } : {}) },
    });
  });
  return { stageId: stage.id };
}

/** Apagar etapa com cliente dentro apagaria ou soltaria os cards: precisa movê-los antes. */
export async function deleteJourneyStage({ org, stageId }: { org: OrgContext; stageId: string }) {
  const stage = await requireJourneyStage(org.id, stageId);
  if (stage._count.actions > 0) {
    throw new ORPCError("BAD_REQUEST", { message: "Há clientes nesta etapa. Mova todos (inclusive os arquivados) para outra antes de apagar." });
  }
  await prisma.workspaceColumn.delete({ where: { id: stage.id } });
  return { stageId: stage.id };
}

export async function reorderJourneyStages({ org, workspaceId, stageIds }: { org: OrgContext; workspaceId: string; stageIds: string[] }) {
  const board = await requireJourneyBoard(org.id, workspaceId);
  const columns = await prisma.workspaceColumn.findMany({ where: { workspaceId: board.id }, select: { id: true } });
  const isSameSet = columns.length === new Set(stageIds).size && columns.every((column) => stageIds.includes(column.id));
  if (!isSameSet) throw new ORPCError("CONFLICT", { message: "As etapas mudaram. Recarregue e tente de novo." });
  await prisma.$transaction(stageIds.map((id, order) => prisma.workspaceColumn.update({ where: { id }, data: { order } })));
  return { workspaceId: board.id };
}
