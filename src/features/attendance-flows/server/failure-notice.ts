import "server-only";
import prisma from "@/lib/prisma";
import { createNotification } from "@/features/admin/lib/notification-service";
import { resolveOrgAdmins } from "@/features/alerts/lib/audience-resolver";
import { parseNotifyRecipients } from "@/features/workflows/lib/notify-team-recipients";
import { flowLogError } from "../lib/flow-log";

// O fluxo parou num erro e o cliente ficou sem resposta (spec 0139, CB-21): avisa no sino quem o próprio fluxo já
// avisa e o responsável; sem ninguém, os donos da empresa.

/** Cada mensagem do cliente abre uma execução nova: um aviso por hora basta. */
const NOTICE_INTERVAL_MS = 60 * 60_000;

async function notifyFailedRun(params: { runId: string; workflowId: string; leadId: string }): Promise<void> {
  const lead = await prisma.lead.findUnique({
    where: { id: params.leadId },
    select: {
      name: true,
      phone: true,
      responsibleId: true,
      tracking: { select: { organizationId: true } },
      conversation: { select: { id: true, lastMessage: { select: { fromMe: true } } } },
    },
  });
  // A empresa falou por último: ninguém está esperando (ex.: retomada fora da janela de 24 h).
  if (!lead?.conversation || lead.conversation.lastMessage?.fromMe !== false) return;
  const recentFailures = await prisma.workflowRun.count({
    where: {
      leadId: params.leadId,
      triggerType: "ATTENDANCE_START",
      status: "FAILED",
      id: { not: params.runId },
      startedAt: { gte: new Date(Date.now() - NOTICE_INTERVAL_MS) },
    },
  });
  if (recentFailures > 0) return;

  const { organizationId } = lead.tracking;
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
      type: "LEAD_AWAITING_ATTENTION",
      title: "Cliente sem resposta",
      body: `O atendimento automático falhou e ${leadLabel} ficou sem resposta. Responda pelo chat.`,
      appKey: "tracking",
      actionUrl: `/tracking-chat/${lead.conversation.id}`,
      metadata: { leadId: params.leadId, workflowId: params.workflowId, runId: params.runId },
      severity: "warning",
      skipWhatsApp: true,
    }).catch((error: unknown) => flowLogError("flow.failure_notice_failed", error, { lead: params.leadId, run: params.runId }));
  }
}

/** Nunca lança: o aviso não pode derrubar o encerramento da execução. */
export async function notifyFlowFailure(params: { runId: string; workflowId: string; leadId: string }): Promise<void> {
  await notifyFailedRun(params).catch((error: unknown) => flowLogError("flow.failure_notice_failed", error, { lead: params.leadId, run: params.runId }));
}

/** O último fluxo do lead falhou e ninguém da equipe respondeu depois: o selo do chat não pode dizer "IA respondendo". */
export async function hasUnresolvedFlowFailure(lead: { id: string; lastHumanReplyAt: Date | null }): Promise<boolean> {
  const lastRun = await prisma.workflowRun.findFirst({
    where: { leadId: lead.id, triggerType: "ATTENDANCE_START" },
    orderBy: { startedAt: "desc" },
    select: { status: true, startedAt: true },
  });
  if (lastRun?.status !== "FAILED") return false;
  return !lead.lastHumanReplyAt || lead.lastHumanReplyAt < lastRun.startedAt;
}
