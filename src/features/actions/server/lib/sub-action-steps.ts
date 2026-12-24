import "server-only";
import { ORPCError } from "@orpc/server";
import prisma from "@/lib/prisma";
import { findSubActionInOrg } from "./action-access";

// Subitens de um item do checklist (spec 0193, RF-27): só título e feito. Concluir todos não conclui o item, porque
// concluir o item pode mandar mensagem ao cliente.

export const STEPS_PER_ITEM = 50;
export const STEP_TITLE_MAX = 200;
export const STEPS_QUERY = {
  orderBy: [{ order: "asc" as const }, { createdAt: "asc" as const }],
  select: { id: true, title: true, isDone: true },
};

export async function createSubActionStep({ organizationId, subActionId, title }: { organizationId: string; subActionId: string; title: string }) {
  const subAction = await findSubActionInOrg(subActionId, organizationId);
  if (!subAction) throw new ORPCError("NOT_FOUND", { message: "Item não encontrado" });
  const { _count, _max } = await prisma.subActionStep.aggregate({ where: { subActionId }, _count: { _all: true }, _max: { order: true } });
  if (_count._all >= STEPS_PER_ITEM) throw new ORPCError("BAD_REQUEST", { message: `Cada item tem no máximo ${STEPS_PER_ITEM} subitens.` });
  return prisma.subActionStep.create({ data: { subActionId, title, order: (_max.order ?? -1) + 1 }, select: STEPS_QUERY.select });
}

const stepInOrg = (stepId: string, organizationId: string) => ({ id: stepId, subAction: { action: { workspace: { organizationId } } } });

export async function updateSubActionStep({ organizationId, stepId, ...data }: { organizationId: string; stepId: string; title?: string; isDone?: boolean }) {
  const { count } = await prisma.subActionStep.updateMany({ where: stepInOrg(stepId, organizationId), data });
  if (count === 0) throw new ORPCError("NOT_FOUND", { message: "Subitem não encontrado" });
  return { stepId };
}

export async function deleteSubActionStep({ organizationId, stepId }: { organizationId: string; stepId: string }) {
  const { count } = await prisma.subActionStep.deleteMany({ where: stepInOrg(stepId, organizationId) });
  if (count === 0) throw new ORPCError("NOT_FOUND", { message: "Subitem não encontrado" });
  return { stepId };
}
