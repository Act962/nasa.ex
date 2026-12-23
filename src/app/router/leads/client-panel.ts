import { ORPCError } from "@orpc/server";
import { z } from "zod";
import { requiredAuthMiddleware } from "@/app/middlewares/auth";
import { base } from "@/app/middlewares/base";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import prisma from "@/lib/prisma";
import { hasAppPermission } from "@/features/permissions/server/app-permission";
import { moveWorkspaceAction } from "@/features/actions/server/lib/action-commands";
import { postActionChatMessage } from "@/features/actions/server/lib/action-chat-commands";
import {
  assertOrgManager,
  checklistTemplateSchema,
  ensureStageChecklistSafely,
  getClientPanel,
  attachClientJourneyFile,
  getPublicClientJourney,
  getJourneyDashboard,
  getOrgPanelLabels,
  listClientJourneys,
  parseChecklistTemplate,
  requireVisibleLead,
  startClientJourney,
  updateClientJourneyItem,
} from "@/features/leads/server/client-journey";

// Painel do cliente na ficha do lead (spec 0193, etapa 1).

const authed = base.use(requiredAuthMiddleware).use(requireOrgMiddleware);

function toActor(user: { id: string; name: string; email: string; image?: string | null }) {
  return { id: user.id, name: user.name, email: user.email, image: user.image ?? null };
}

async function requireJourneyAction(organizationId: string, leadId: string, workspaceId: string | null) {
  if (!workspaceId) throw new ORPCError("BAD_REQUEST", { message: "Este funil ainda não tem um quadro de acompanhamento." });
  const action = await prisma.action.findFirst({
    where: { leadId, workspaceId, isArchived: false, workspace: { organizationId } },
    orderBy: { createdAt: "desc" },
    select: { id: true, title: true, workspaceId: true, organizationId: true, participants: { select: { userId: true } } },
  });
  if (!action) throw new ORPCError("NOT_FOUND", { message: "O acompanhamento deste cliente ainda não foi iniciado." });
  return action;
}

export const getLeadClientPanel = authed.input(z.object({ leadId: z.string().min(1) })).handler(async ({ input, context }) => {
  const canSeeValues = await hasAppPermission(context.org.id, context.user.id, "lead-produtos", "canView");
  return getClientPanel({ org: context.org, userId: context.user.id, leadId: input.leadId, canSeeValues });
});

export const startLeadClientJourney = authed.input(z.object({ leadId: z.string().min(1) })).handler(async ({ input, context }) => {
  return startClientJourney({ org: context.org, actor: toActor(context.user), leadId: input.leadId });
});

export const moveLeadClientJourneyStage = authed
  .input(z.object({ leadId: z.string().min(1), stageId: z.string().min(1) }))
  .handler(async ({ input, context }) => {
    const lead = await requireVisibleLead(context.org, context.user.id, input.leadId);
    const action = await requireJourneyAction(context.org.id, lead.id, lead.tracking.journeyWorkspaceId);
    await moveWorkspaceAction({
      organizationId: context.org.id,
      actor: toActor(context.user),
      actionId: action.id,
      columnId: input.stageId,
      workspaceId: action.workspaceId,
    });
    return { actionId: action.id };
  });

/** Quem enxerga o cliente pode conversar sobre ele: entra como participante do card (RF-7). */
export const commentOnLeadClientJourney = authed
  .input(z.object({ leadId: z.string().min(1), body: z.string().trim().min(1).max(4000) }))
  .handler(async ({ input, context }) => {
    const lead = await requireVisibleLead(context.org, context.user.id, input.leadId);
    const action = await requireJourneyAction(context.org.id, lead.id, lead.tracking.journeyWorkspaceId);
    const participantUserIds = action.participants.map((participant) => participant.userId);
    if (!participantUserIds.includes(context.user.id)) {
      await prisma.actionsUserParticipant.upsert({
        where: { actionId_userId: { actionId: action.id, userId: context.user.id } },
        update: {},
        create: { actionId: action.id, userId: context.user.id },
      });
      participantUserIds.push(context.user.id);
    }
    const message = await postActionChatMessage({
      organizationId: context.org.id,
      actor: toActor(context.user),
      action: { id: action.id, title: action.title, workspaceId: action.workspaceId, organizationId: action.organizationId },
      participantUserIds,
      body: input.body,
    });
    return { messageId: message.id };
  });

/** Configuração do quadro da jornada por funil, do modelo de cada etapa e dos nomes (RF-1, RF-4, RF-13). */
export const getClientJourneySettings = authed.input(z.object({ trackingId: z.string().min(1) })).handler(async ({ input, context }) => {
  const tracking = await prisma.tracking.findFirst({
    where: { id: input.trackingId, organizationId: context.org.id },
    select: { id: true, journeyWorkspaceId: true },
  });
  if (!tracking) throw new ORPCError("NOT_FOUND", { message: "Funil não encontrado" });
  const [labels, workspaces, columns] = await Promise.all([
    getOrgPanelLabels(context.org.id),
    prisma.workspace.findMany({
      where: { organizationId: context.org.id, isArchived: false, isTemplate: false },
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    }),
    tracking.journeyWorkspaceId
      ? prisma.workspaceColumn.findMany({
          where: { workspaceId: tracking.journeyWorkspaceId, workspace: { organizationId: context.org.id } },
          orderBy: { order: "asc" },
          select: { id: true, name: true, color: true, checklistTemplate: true },
        })
      : [],
  ]);
  const members = tracking.journeyWorkspaceId
    ? await prisma.workspaceMember.findMany({
        where: { workspaceId: tracking.journeyWorkspaceId },
        select: { user: { select: { id: true, name: true } } },
      })
    : [];
  return {
    labels,
    journeyWorkspaceId: tracking.journeyWorkspaceId,
    workspaces,
    stages: columns.map((column) => ({ ...column, checklistTemplate: parseChecklistTemplate(column.checklistTemplate) })),
    members: members.map((member) => member.user),
  };
});

export const setTrackingJourneyWorkspace = authed
  .input(z.object({ trackingId: z.string().min(1), workspaceId: z.string().min(1).nullable() }))
  .handler(async ({ input, context }) => {
    assertOrgManager(context.org, context.user.id);
    const tracking = await prisma.tracking.findFirst({ where: { id: input.trackingId, organizationId: context.org.id }, select: { id: true } });
    if (!tracking) throw new ORPCError("NOT_FOUND", { message: "Funil não encontrado" });
    if (input.workspaceId) {
      const workspace = await prisma.workspace.findFirst({ where: { id: input.workspaceId, organizationId: context.org.id }, select: { id: true } });
      if (!workspace) throw new ORPCError("NOT_FOUND", { message: "Quadro não encontrado" });
    }
    await prisma.tracking.update({ where: { id: tracking.id }, data: { journeyWorkspaceId: input.workspaceId } });
    return { trackingId: tracking.id };
  });

export const setJourneyStageChecklist = authed
  .input(z.object({ stageId: z.string().min(1), items: checklistTemplateSchema }))
  .handler(async ({ input, context }) => {
    assertOrgManager(context.org, context.user.id);
    const { count } = await prisma.workspaceColumn.updateMany({
      where: { id: input.stageId, workspace: { organizationId: context.org.id } },
      data: { checklistTemplate: input.items },
    });
    if (count === 0) throw new ORPCError("NOT_FOUND", { message: "Etapa não encontrada" });
    return { stageId: input.stageId };
  });

export const updateClientPanelLabels = authed
  .input(z.object({ panelLabel: z.string().trim().max(30).nullable(), stageLabel: z.string().trim().max(30).nullable() }))
  .handler(async ({ input, context }) => {
    assertOrgManager(context.org, context.user.id);
    await prisma.organization.update({
      where: { id: context.org.id },
      data: { clientPanelLabel: input.panelLabel || null, journeyStageLabel: input.stageLabel || null },
    });
    return getOrgPanelLabels(context.org.id);
  });


export const listLeadClientJourneys = authed
  .input(z.object({ search: z.string().max(80).default("") }))
  .handler(async ({ input, context }) => {
    const [result, labels] = await Promise.all([
      listClientJourneys({ org: context.org, userId: context.user.id, search: input.search }),
      getOrgPanelLabels(context.org.id),
    ]);
    return { ...result, labels };
  });

export const updateLeadClientJourneyItem = authed
  .input(
    z.object({
      leadId: z.string().min(1),
      subActionId: z.string().min(1),
      title: z.string().trim().min(1).max(200).optional(),
      finishDate: z.coerce.date().nullable().optional(),
      responsibleId: z.string().min(1).nullable().optional(),
      isClientVisible: z.boolean().optional(),
      completedByFormId: z.string().min(1).nullable().optional(),
    }),
  )
  .handler(async ({ input, context }) => updateClientJourneyItem({ org: context.org, userId: context.user.id, ...input }));

export const getLeadJourneyDashboard = authed
  .input(
    z.object({
      from: z.coerce.date().nullable().optional(),
      to: z.coerce.date().nullable().optional(),
      tagIds: z.array(z.string().min(1)).max(50).optional(),
      userIds: z.array(z.string().min(1)).max(50).optional(),
    }),
  )
  .handler(async ({ input, context }) => getJourneyDashboard({ org: context.org, userId: context.user.id, filters: input }));

export const attachLeadClientJourneyFile = authed
  .input(
    z.object({
      leadId: z.string().min(1),
      subActionId: z.string().min(1),
      name: z.string().trim().min(1).max(200),
      fileUrl: z.string().min(1).max(1000),
      mimeType: z.string().min(1).max(120),
    }),
  )
  .handler(async ({ input, context }) =>
    attachClientJourneyFile({
      org: context.org,
      userId: context.user.id,
      leadId: input.leadId,
      subActionId: input.subActionId,
      file: { name: input.name, fileUrl: input.fileUrl, mimeType: input.mimeType },
    }),
  );

/** "O que falta" no link do cliente (RF-9): aberto pelo token do lead, só itens visíveis ao cliente. */
export const getPublicLeadClientJourney = base
  .input(z.object({ token: z.string().min(10).max(200) }))
  .handler(async ({ input }) => ({ journey: await getPublicClientJourney(input.token) }));
