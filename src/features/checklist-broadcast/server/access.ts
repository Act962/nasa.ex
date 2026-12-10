import "server-only";
import prisma from "@/lib/prisma";

export async function findOrgWorkspace(
  workspaceId: string,
  organizationId: string,
) {
  return prisma.workspace.findFirst({
    where: { id: workspaceId, organizationId },
    select: { id: true, name: true },
  });
}

export async function findOrgAction(actionId: string, organizationId: string) {
  return prisma.action.findFirst({
    where: { id: actionId, workspace: { organizationId } },
    select: { id: true, title: true, workspaceId: true },
  });
}

export async function findOrgUazapiInstance(
  instanceId: string,
  organizationId: string,
) {
  return prisma.whatsAppInstance.findFirst({
    where: {
      id: instanceId,
      organizationId,
      provider: "UAZAPI",
      isActive: true,
    },
    select: { id: true, apiKey: true, baseUrl: true, status: true },
  });
}
