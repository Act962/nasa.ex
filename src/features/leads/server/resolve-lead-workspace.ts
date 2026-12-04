import "server-only";

import { Prisma } from "@/generated/prisma/client";
import prisma from "@/lib/prisma";

// Onde nasce uma tarefa ligada a um lead: o Workspace conectado ao funil do lead e a
// primeira coluna dele. Usado pela "tarefa pelo lead" e pela O.S. do Forge (spec 0162, D-3).

export type LeadWorkspaceTarget =
  | { isResolved: true; workspaceId: string; columnId: string; order: Prisma.Decimal }
  | { isResolved: false; reason: "no_workspace" | "no_column" };

export const NO_WORKSPACE_MESSAGE =
  "Nenhum workspace conectado a este tracking. Vincule um workspace nas configurações antes de criar tarefas pelo lead.";
export const NO_COLUMN_MESSAGE = "O workspace de destino não tem colunas";

export async function resolveLeadWorkspaceTarget(params: {
  organizationId: string;
  trackingId: string;
  workspaceId?: string;
  columnId?: string;
}): Promise<LeadWorkspaceTarget> {
  const workspace = await prisma.workspace.findFirst({
    where: {
      organizationId: params.organizationId,
      trackingId: params.trackingId,
      ...(params.workspaceId ? { id: params.workspaceId } : {}),
    },
    orderBy: { createdAt: "asc" },
    select: { id: true },
  });
  if (!workspace) return { isResolved: false, reason: "no_workspace" };

  const column = await prisma.workspaceColumn.findFirst({
    where: { workspaceId: workspace.id, ...(params.columnId ? { id: params.columnId } : {}) },
    orderBy: { order: "asc" },
    select: { id: true },
  });
  if (!column) return { isResolved: false, reason: "no_column" };

  // A tarefa nova entra no topo da coluna.
  const firstAction = await prisma.action.findFirst({
    where: { columnId: column.id },
    orderBy: { order: "asc" },
    select: { order: true },
  });
  const order = firstAction ? Prisma.Decimal.sub(firstAction.order, 1) : new Prisma.Decimal(0);
  return { isResolved: true, workspaceId: workspace.id, columnId: column.id, order };
}
