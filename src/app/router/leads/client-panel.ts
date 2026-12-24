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
  getClientPanel,
  attachClientJourneyFile,
  getPublicClientJourney,
  requireVisibleLead,
  startClientJourney,
  updateClientJourneyItem,
  updateOrgPanelLabels,
} from "@/features/leads/server/client-journey";
import {
  addJourneyStage,
  createJourneyBoard,
  deleteJourneyStage,
  getJourneyConfig,
  getNewJourneyOptions,
  reorderJourneyStages,
  saveJourneyStage,
  setBoardAsJourney,
  updateJourneyBoard,
} from "@/features/leads/server/client-journey-config";
import { getJourneyBoard, getJourneyHome, searchJourneyLeads } from "@/features/leads/server/client-journey-overview";
import { checklistTemplateSchema } from "@/features/leads/lib/client-journey-template";

// Painel do cliente na ficha do lead (spec 0193, etapa 1).

const authed = base.use(requiredAuthMiddleware).use(requireOrgMiddleware);

function toActor(user: { id: string; name: string; email: string; image?: string | null }) {
  return { id: user.id, name: user.name, email: user.email, image: user.image ?? null };
}

async function requireJourneyAction(organizationId: string, leadId: string, workspaceId: string) {
  const action = await prisma.action.findFirst({
    where: { leadId, workspaceId, isArchived: false, workspace: { organizationId, isClientJourney: true } },
    orderBy: { createdAt: "desc" },
    select: { id: true, title: true, workspaceId: true, organizationId: true, participants: { select: { userId: true } } },
  });
  if (!action) throw new ORPCError("NOT_FOUND", { message: "O acompanhamento deste cliente ainda não foi iniciado." });
  return action;
}

export const getLeadClientPanel = authed.input(z.object({ leadId: z.string().min(1), workspaceId: z.string().min(1).nullable().optional() })).handler(async ({ input, context }) => {
  const canSeeValues = await hasAppPermission(context.org.id, context.user.id, "lead-produtos", "canView");
  return getClientPanel({ org: context.org, userId: context.user.id, leadId: input.leadId, workspaceId: input.workspaceId, canSeeValues });
});

export const startLeadClientJourney = authed
  .input(z.object({ leadId: z.string().min(1), workspaceId: z.string().min(1) }))
  .handler(async ({ input, context }) => startClientJourney({ org: context.org, actor: toActor(context.user), ...input }));

export const moveLeadClientJourneyStage = authed
  .input(z.object({ leadId: z.string().min(1), workspaceId: z.string().min(1), stageId: z.string().min(1) }))
  .handler(async ({ input, context }) => {
    const lead = await requireVisibleLead(context.org, context.user.id, input.leadId);
    const action = await requireJourneyAction(context.org.id, lead.id, input.workspaceId);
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
  .input(z.object({ leadId: z.string().min(1), workspaceId: z.string().min(1), body: z.string().trim().min(1).max(4000) }))
  .handler(async ({ input, context }) => {
    const lead = await requireVisibleLead(context.org, context.user.id, input.leadId);
    const action = await requireJourneyAction(context.org.id, lead.id, input.workspaceId);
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

const managerOnly = authed.use(async ({ context, next }) => {
  assertOrgManager(context.org, context.user.id);
  return next();
});

/** Configuração das jornadas (RF-17): só gestor da empresa. */
export const getClientJourneyConfig = managerOnly
  .input(z.object({ workspaceId: z.string().min(1) }))
  .handler(async ({ input, context }) => getJourneyConfig({ org: context.org, workspaceId: input.workspaceId }));

export const getNewClientJourneyOptions = managerOnly.handler(async ({ context }) => getNewJourneyOptions(context.org));

export const createClientJourneyBoard = managerOnly
  .input(z.object({ name: z.string().trim().min(1).max(80), copyFromId: z.string().min(1).nullable().optional() }))
  .handler(async ({ input, context }) => createJourneyBoard({ org: context.org, userId: context.user.id, ...input }));

export const setClientJourneyBoardFlag = managerOnly
  .input(z.object({ workspaceId: z.string().min(1), isClientJourney: z.boolean() }))
  .handler(async ({ input, context }) => setBoardAsJourney({ org: context.org, ...input }));

export const updateClientJourneyBoard = managerOnly
  .input(
    z.object({
      workspaceId: z.string().min(1),
      name: z.string().trim().min(1).max(80).optional(),
      senderTrackingId: z.string().min(1).nullable().optional(),
    }),
  )
  .handler(async ({ input, context }) => updateJourneyBoard({ org: context.org, ...input }));

export const addClientJourneyStage = managerOnly
  .input(z.object({ workspaceId: z.string().min(1), name: z.string().trim().min(1).max(80) }))
  .handler(async ({ input, context }) => addJourneyStage({ org: context.org, ...input }));

export const saveClientJourneyStage = managerOnly
  .input(z.object({ stageId: z.string().min(1), name: z.string().trim().min(1).max(80).optional(), items: z.object({ previous: checklistTemplateSchema, next: checklistTemplateSchema }).optional() }))
  .handler(async ({ input, context }) => saveJourneyStage({ org: context.org, ...input }));

export const deleteClientJourneyStage = managerOnly
  .input(z.object({ stageId: z.string().min(1) }))
  .handler(async ({ input, context }) => deleteJourneyStage({ org: context.org, ...input }));

export const reorderClientJourneyStages = managerOnly
  .input(z.object({ workspaceId: z.string().min(1), stageIds: z.array(z.string().min(1)).min(1).max(100) }))
  .handler(async ({ input, context }) => reorderJourneyStages({ org: context.org, ...input }));

export const updateClientPanelLabels = managerOnly
  .input(z.object({ panelLabel: z.string().trim().max(30).nullable(), stageLabel: z.string().trim().max(30).nullable() }))
  .handler(async ({ input, context }) => updateOrgPanelLabels(context.org.id, input));

export const getClientJourneyHome = authed.handler(async ({ context }) => getJourneyHome({ org: context.org, userId: context.user.id }));

export const getClientJourneyBoard = authed
  .input(
    z.object({
      workspaceId: z.string().min(1),
      search: z.string().max(80).optional(),
      stageId: z.string().min(1).nullable().optional(),
      from: z.date().nullable().optional(),
      to: z.date().nullable().optional(),
      tagIds: z.array(z.string()).max(50).optional(),
      userIds: z.array(z.string()).max(50).optional(),
      page: z.number().int().min(1).optional(),
    }),
  )
  .handler(async ({ input: { workspaceId, ...filters }, context }) => getJourneyBoard({ org: context.org, userId: context.user.id, workspaceId, filters }));

export const searchClientJourneyLeads = authed
  .input(z.object({ search: z.string().max(80) }))
  .handler(async ({ input, context }) => searchJourneyLeads({ org: context.org, userId: context.user.id, search: input.search }));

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
