import { ORPCError } from "@orpc/server";
import { resolveWorkspaceWriteAccess } from "@/features/workspace/server/lib/workspace-access";

export async function assertCanEditWorkspaceColumns(
  workspaceId: string,
  organizationId: string,
  userId: string,
) {
  const access = await resolveWorkspaceWriteAccess(
    workspaceId,
    organizationId,
    userId,
  );

  if (!access) {
    throw new ORPCError("NOT_FOUND", { message: "Workspace não encontrado" });
  }

  if (access === "read-only") {
    throw new ORPCError("FORBIDDEN", {
      message: "Você só pode ver este workspace, não mexer nas colunas.",
    });
  }
}
