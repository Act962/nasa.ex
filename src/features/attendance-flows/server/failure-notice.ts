import "server-only";
import prisma from "@/lib/prisma";
import { createNotification } from "@/features/admin/lib/notification-service";
import { resolveOrgAdmins } from "@/features/alerts/lib/audience-resolver";
import { parseNotifyRecipients } from "@/features/workflows/lib/notify-team-recipients";
import { flowLogError } from "../lib/flow-log";

// O fluxo parou num erro e o cliente ficou sem resposta (spec 0139, CB-21): avisa no sino quem o próprio fluxo já
// avisa e o responsável; sem ninguém, os donos da empresa.

const NOTICE_TYPE = "LEAD_AWAITING_ATTENTION";
const NOTICE_CAUSE = "flow_failed";

/** Cada mensagem do cliente abre uma execução nova: um aviso por hora basta. */
const NOTICE_INTERVAL_MS = 60 * 60_000;
const FAILURE_BADGE_MAX_AGE_MS = 24 * 60 * 60_000;

/** A última mensagem gravada é do cliente. `Conversation.lastMessage` não serve: os envios de fluxo não o atualizam. */
async function isClientWaiting(leadId: string): Promise<boolean> {
  const latestMessage = await prisma.message.findFirst({
    where: { conversation: { leadId } },
    orderBy: { createdAt: "desc" },
    select: { fromMe: true },
  });
  return latestMessage?.fromMe === false;
}

/** Já avisou nesta hora? Resposta da equipe depois do aviso zera a conta: a falha seguinte é outra espera. */
async function hasRecentNotice(params: { leadId: string; organizationId: string; lastHumanReplyAt: Date | null }): Promise<boolean> {
  const intervalStart = Date.now() - NOTICE_INTERVAL_MS;
  const notice = await prisma.adminNotification.findFirst({
    where: {
      organizationId: params.organizationId,
      type: NOTICE_TYPE,
      createdAt: { gte: new Date(Math.max(intervalStart, params.lastHumanReplyAt?.getTime() ?? 0)) },
      AND: [{ metadata: { path: ["leadId"], equals: params.leadId } }, { metadata: { path: ["cause"], equals: NOTICE_CAUSE } }],
    },
    select: { id: true },
  });
  return notice !== null;
}

async function notifyFailedRun(params: { runId: string; workflowId: string; leadId: string }): Promise<void> {
  const lead = await prisma.lead.findUnique({
    where: { id: params.leadId },
    select: {
      name: true,
      phone: true,
      responsibleId: true,
      lastHumanReplyAt: true,
      tracking: { select: { organizationId: true } },
      conversation: { select: { id: true } },
    },
  });
  // A empresa falou por último: ninguém está esperando (ex.: retomada fora da janela de 24 h).
  if (!lead?.conversation || !(await isClientWaiting(params.leadId))) return;
  const { organizationId } = lead.tracking;
  if (await hasRecentNotice({ leadId: params.leadId, organizationId, lastHumanReplyAt: lead.lastHumanReplyAt })) return;

  const noticeNodes = await prisma.node.findMany({ where: { workflowId: params.workflowId, type: "NOTIFY_TEAM" }, select: { data: true } });
  const candidateIds = [
    ...new Set([...(lead.responsibleId ? [lead.responsibleId] : []), ...noticeNodes.flatMap((node) => parseNotifyRecipients(node.data)?.userIds ?? [])]),
  ];
  const members = candidateIds.length > 0 ? await prisma.member.findMany({ where: { organizationId, userId: { in: candidateIds } }, select: { userId: true } }) : [];
  const recipientIds = members.length > 0 ? members.map((member) => member.userId) : await resolveOrgAdmins(organizationId);
  const leadLabel = lead.name && lead.name !== "Sem nome" ? lead.name : (lead.phone ?? "Um cliente");
  for (const userId of recipientIds) {
    await createNotification({
      userId,
      organizationId,
      type: NOTICE_TYPE,
      title: "Cliente sem resposta",
      body: `O atendimento automático falhou e ${leadLabel} ficou sem resposta. Responda pelo chat.`,
      appKey: "tracking",
      actionUrl: `/tracking-chat/${lead.conversation.id}`,
      metadata: { cause: NOTICE_CAUSE, leadId: params.leadId, workflowId: params.workflowId, runId: params.runId },
      severity: "warning",
      skipWhatsApp: true,
    }).catch((error: unknown) => flowLogError("flow.failure_notice_failed", error, { lead: params.leadId, run: params.runId }));
  }
}

/** Nunca lança: o aviso não pode derrubar o encerramento da execução. */
export async function notifyFlowFailure(params: { runId: string; workflowId: string; leadId: string }): Promise<void> {
  await notifyFailedRun(params).catch((error: unknown) => flowLogError("flow.failure_notice_failed", error, { lead: params.leadId, run: params.runId }));
}

/** O último fluxo do lead falhou há menos de 24 h e o cliente segue sem resposta de ninguém: o selo do chat não pode dizer "IA respondendo". */
export async function hasUnresolvedFlowFailure(lead: { id: string; lastHumanReplyAt: Date | null }): Promise<boolean> {
  const lastRun = await prisma.workflowRun.findFirst({
    where: { leadId: lead.id, triggerType: "ATTENDANCE_START" },
    orderBy: { startedAt: "desc" },
    select: { status: true, startedAt: true },
  });
  if (lastRun?.status !== "FAILED" || Date.now() - lastRun.startedAt.getTime() > FAILURE_BADGE_MAX_AGE_MS) return false;
  if (lead.lastHumanReplyAt && lead.lastHumanReplyAt >= lastRun.startedAt) return false;
  return isClientWaiting(lead.id);
}
