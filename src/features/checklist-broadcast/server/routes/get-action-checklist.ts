import { base } from "@/app/middlewares/base";
import { requiredAuthMiddleware } from "@/app/middlewares/auth";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import prisma from "@/lib/prisma";
import { z } from "zod";
import { previewChecklist } from "../../lib/send-checklist";

export const getActionChecklistBroadcast = base
  .use(requiredAuthMiddleware)
  .use(requireOrgMiddleware)
  .input(z.object({ actionId: z.string() }))
  .handler(async ({ input, context, errors }) => {
    const preview = await previewChecklist({
      actionId: input.actionId,
      organizationId: context.org.id,
    });
    if (!preview) throw errors.NOT_FOUND({ message: "Card não encontrado" });

    const cardSettings = await prisma.actionChecklistBroadcast.findUnique({
      where: { actionId: input.actionId },
      select: { groupJid: true, groupName: true, audience: true },
    });
    const workspaceSettings =
      await prisma.workspaceChecklistBroadcast.findFirst({
        where: { workspace: { actions: { some: { id: input.actionId } } } },
        select: { instanceId: true },
      });

    const clientGroup = await findClientGroupForAction({
      actionId: input.actionId,
      organizationId: context.org.id,
      workspaceInstanceId: workspaceSettings?.instanceId ?? null,
    });

    return {
      instanceId: workspaceSettings?.instanceId ?? null,
      clientGroup,
      isInstanceReady: preview.isInstanceReady,
      target: preview.target
        ? {
            groupJid: preview.target.groupJid,
            groupName: preview.target.groupName,
            audience: preview.target.audience,
            isInherited: preview.target.isInherited,
          }
        : null,
      cardOverride: cardSettings?.groupJid
        ? {
            groupJid: cardSettings.groupJid,
            groupName: cardSettings.groupName,
            audience: cardSettings.audience,
          }
        : null,
      previewText: preview.message.text,
      summary: preview.message.summary,
      lastSentAt: preview.lastSentAt,
      lastSentTrigger: preview.lastSentTrigger,
    };
  });

// Grupo do cliente avisado pelo n8n no contrato mais recente do lead do card (spec 0179, RF-F2-9).
// Só vale se foi criado pelo mesmo número do quadro, ou por número não identificado.
async function findClientGroupForAction(params: {
  actionId: string;
  organizationId: string;
  workspaceInstanceId: string | null;
}): Promise<{ groupJid: string; groupName: string } | null> {
  const action = await prisma.action.findFirst({
    where: { id: params.actionId, organizationId: params.organizationId },
    select: { leadId: true },
  });
  if (!action?.leadId) return null;
  const contract = await prisma.forgeContract.findFirst({
    where: {
      organizationId: params.organizationId,
      leadId: action.leadId,
      whatsappGroupStatus: "CREATED",
      whatsappGroupJid: { not: null },
    },
    orderBy: { createdAt: "desc" },
    select: { whatsappGroupJid: true, whatsappGroupName: true, whatsappGroupInstanceId: true },
  });
  if (!contract?.whatsappGroupJid) return null;
  const isSameNumber =
    !contract.whatsappGroupInstanceId || contract.whatsappGroupInstanceId === params.workspaceInstanceId;
  if (!isSameNumber) return null;
  return { groupJid: contract.whatsappGroupJid, groupName: contract.whatsappGroupName ?? contract.whatsappGroupJid };
}
