import "server-only";
import prisma from "@/lib/prisma";
import { Prisma } from "@/generated/prisma/client";
import { computeNextDueDate, resolveMonthlyAnchorDay, shiftByDelta, type ActionRecurrenceValue } from "../../lib/action-recurrence";

// Ao concluir uma ação que se repete, cria a próxima da série (spec 0203, RF-3 a RF-7, D-3).

/** Meses anteriores olhados para achar o dia da série: basta passar pelos meses curtos seguidos. */
const ANCHOR_LOOKBACK = 12;

/** Depois de concluir: falha aqui não desfaz a conclusão. */
export async function createNextRecurringActionSafely(actionId: string): Promise<void> {
  await createNextRecurringAction(actionId).catch((recurrenceError: unknown) =>
    console.error("[acao-repete] próxima ação não criada", recurrenceError),
  );
}

async function findMonthlyAnchorDay(seriesId: string, dueDate: Date): Promise<number> {
  const previousActions = await prisma.action.findMany({
    where: { recurrenceSeriesId: seriesId, dueDate: { lt: dueDate } },
    orderBy: { dueDate: "desc" },
    take: ANCHOR_LOOKBACK,
    select: { dueDate: true },
  });
  return resolveMonthlyAnchorDay(dueDate, previousActions.flatMap((previous) => (previous.dueDate ? [previous.dueDate] : [])));
}

async function createNextRecurringAction(actionId: string): Promise<string | null> {
  const done = await prisma.action.findUnique({
    where: { id: actionId },
    select: {
      id: true,
      title: true,
      description: true,
      priority: true,
      type: true,
      dueDate: true,
      startDate: true,
      endDate: true,
      workspaceId: true,
      trackingId: true,
      organizationId: true,
      createdBy: true,
      leadId: true,
      orgProjectId: true,
      recurrence: true,
      recurrenceEndsAt: true,
      recurrenceSeriesId: true,
      recurrenceNextActionId: true,
      tags: { select: { tagId: true } },
      participants: { select: { userId: true } },
      responsibles: { select: { userId: true } },
      subActionGroups: { select: { id: true, name: true, order: true, isOpen: true, stageColumnId: true } },
      subActions: { select: { title: true, description: true, groupId: true, order: true, isClientVisible: true } },
    },
  });
  if (!done?.recurrence || !done.dueDate || done.recurrenceNextActionId) return null;

  const seriesId = done.recurrenceSeriesId ?? done.id;
  const anchorDay = done.recurrence === "MONTHLY" ? await findMonthlyAnchorDay(seriesId, done.dueDate) : undefined;
  const nextDueDate = computeNextDueDate({
    recurrence: done.recurrence as ActionRecurrenceValue,
    dueDate: done.dueDate,
    anchorDay,
    endsAt: done.recurrenceEndsAt,
  });
  if (!nextDueDate) return null;

  const firstColumn = await prisma.workspaceColumn.findFirst({
    where: { workspaceId: done.workspaceId },
    orderBy: { order: "asc" },
    select: { id: true },
  });
  if (!firstColumn) {
    console.warn("[acao-repete] workspace sem colunas; próxima não criada", done.workspaceId);
    return null;
  }
  const topAction = await prisma.action.findFirst({
    where: { columnId: firstColumn.id, workspaceId: done.workspaceId },
    orderBy: { order: "asc" },
    select: { order: true },
  });
  const order = topAction ? Prisma.Decimal.sub(topAction.order, 1) : new Prisma.Decimal(0);

  return prisma.$transaction(async (tx) => {
    const next = await tx.action.create({
      data: {
        title: done.title,
        description: done.description,
        priority: done.priority,
        type: done.type,
        dueDate: nextDueDate,
        startDate: shiftByDelta(done.startDate, done.dueDate!, nextDueDate),
        endDate: shiftByDelta(done.endDate, done.dueDate!, nextDueDate),
        workspaceId: done.workspaceId,
        columnId: firstColumn.id,
        order,
        trackingId: done.trackingId,
        organizationId: done.organizationId,
        createdBy: done.createdBy,
        leadId: done.leadId,
        orgProjectId: done.orgProjectId,
        recurrence: done.recurrence,
        recurrenceEndsAt: done.recurrenceEndsAt,
        recurrenceSeriesId: seriesId,
      },
      select: { id: true },
    });
    // Só uma conclusão leva: dois cliques ou concluir de novo não criam outra (D-3).
    const claimed = await tx.action.updateMany({
      where: { id: done.id, recurrenceNextActionId: null },
      data: { recurrenceNextActionId: next.id, recurrenceSeriesId: seriesId },
    });
    if (claimed.count === 0) throw new RecurrenceAlreadyCreatedError();

    if (done.tags.length > 0) {
      await tx.actionTag.createMany({ data: done.tags.map((tag) => ({ actionId: next.id, tagId: tag.tagId })), skipDuplicates: true });
    }
    if (done.participants.length > 0) {
      await tx.actionsUserParticipant.createMany({ data: done.participants.map((participant) => ({ actionId: next.id, userId: participant.userId })) });
    }
    if (done.responsibles.length > 0) {
      await tx.actionsUserResponsible.createMany({ data: done.responsibles.map((responsible) => ({ actionId: next.id, userId: responsible.userId })) });
    }
    const groupIdMap = new Map<string, string>();
    for (const group of done.subActionGroups) {
      const copiedGroup = await tx.subActionGroup.create({
        data: { actionId: next.id, name: group.name, order: group.order, isOpen: group.isOpen, stageColumnId: group.stageColumnId },
        select: { id: true },
      });
      groupIdMap.set(group.id, copiedGroup.id);
    }
    if (done.subActions.length > 0) {
      await tx.subActions.createMany({
        data: done.subActions.map((subAction) => ({
          actionId: next.id,
          title: subAction.title,
          description: subAction.description,
          order: subAction.order,
          isClientVisible: subAction.isClientVisible,
          groupId: subAction.groupId ? groupIdMap.get(subAction.groupId) ?? null : null,
        })),
      });
    }
    return next.id;
  }).catch((creationError: unknown) => {
    if (creationError instanceof RecurrenceAlreadyCreatedError) return null;
    throw creationError;
  });
}

class RecurrenceAlreadyCreatedError extends Error {}
