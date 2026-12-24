import "server-only";
import { ORPCError } from "@orpc/server";
import prisma from "@/lib/prisma";
import { findSubActionInOrg } from "./action-access";
import { resolveActionAccess } from "./can-edit-action";

// Subitens de um item do checklist (spec 0193, RF-27): só título e feito. Concluir todos não conclui o item, porque
// concluir o item pode mandar mensagem ao cliente.

export const STEPS_PER_ITEM = 50;
export const STEP_TITLE_MAX = 200;
export const STEPS_QUERY = {
  orderBy: [{ order: "asc" as const }, { createdAt: "asc" as const }],
  select: { id: true, title: true, isDone: true },
};

interface StepCaller {
  org: { id: string; members: unknown };
  userId: string;
}

async function assertCanEditAction(actionId: string, { org, userId }: StepCaller) {
  const access = await resolveActionAccess(actionId, { userId, org });
  if (!access?.canEdit) throw new ORPCError("FORBIDDEN", { message: "Você não pode editar este card." });
}

export async function createSubActionStep({ org, userId, subActionId, title }: StepCaller & { subActionId: string; title: string }) {
  const subAction = await findSubActionInOrg(subActionId, org.id);
  if (!subAction) throw new ORPCError("NOT_FOUND", { message: "Item não encontrado" });
  await assertCanEditAction(subAction.actionId, { org, userId });
  const { _count, _max } = await prisma.subActionStep.aggregate({ where: { subActionId }, _count: { _all: true }, _max: { order: true } });
  if (_count._all >= STEPS_PER_ITEM) throw new ORPCError("BAD_REQUEST", { message: `Cada item tem no máximo ${STEPS_PER_ITEM} subitens.` });
  return prisma.subActionStep.create({ data: { subActionId, title, order: (_max.order ?? -1) + 1 }, select: STEPS_QUERY.select });
}

async function assertCanEditStep(stepId: string, { org, userId }: StepCaller) {
  const step = await prisma.subActionStep.findFirst({
    where: { id: stepId, subAction: { action: { workspace: { organizationId: org.id } } } },
    select: { subAction: { select: { actionId: true } } },
  });
  if (!step) throw new ORPCError("NOT_FOUND", { message: "Subitem não encontrado" });
  await assertCanEditAction(step.subAction.actionId, { org, userId });
}

export async function updateSubActionStep({ org, userId, stepId, ...data }: StepCaller & { stepId: string; title?: string; isDone?: boolean }) {
  await assertCanEditStep(stepId, { org, userId });
  const { count } = await prisma.subActionStep.updateMany({ where: { id: stepId }, data });
  if (count === 0) throw new ORPCError("NOT_FOUND", { message: "Subitem não encontrado" });
  return { stepId };
}

export async function deleteSubActionStep({ org, userId, stepId }: StepCaller & { stepId: string }) {
  await assertCanEditStep(stepId, { org, userId });
  const { count } = await prisma.subActionStep.deleteMany({ where: { id: stepId } });
  if (count === 0) throw new ORPCError("NOT_FOUND", { message: "Subitem não encontrado" });
  return { stepId };
}
