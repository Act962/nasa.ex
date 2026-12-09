import "server-only";

import { ORPCError } from "@orpc/server";
import { LeadAction } from "@/generated/prisma/enums";
import prisma from "@/lib/prisma";
import { emitProposalStatusWebhook } from "./forge-webhooks";
import { eventBus } from "@/features/alerts/lib/event-bus";
import { notifyNewTask } from "@/features/actions/server/lib/notify-new-task";
import { recordLeadHistory } from "@/app/router/leads/utils/history";
import { publishLeadClosed } from "@/features/leads/realtime/publish";
import {
  NO_COLUMN_MESSAGE,
  NO_WORKSPACE_MESSAGE,
  resolveLeadWorkspaceTarget,
} from "@/features/leads/server/resolve-lead-workspace";
import { createPaymentEntryRecord } from "@/features/payment/server/entries/create-entry";
import { ensureOrgOwnerPaymentAccess } from "@/features/payment/server/ensure-payment-access";
import { resolveDefaultReceivableTargets } from "@/features/payment/server/entries/default-receivable-targets";
import { hasActionCreatedWorkflow, sendWorkspaceWorkflowEvent } from "@/inngest/utils";
import { summarizeQuote } from "../lib/quote-margin";
import {
  buildServiceOrderDocument,
  buildServiceOrderTitle,
  buildSubtasks,
  planServiceOrderSync,
  type ServiceOrderItem,
} from "../lib/service-order";

// "Aprovado" do orçamento (spec 0162): a O.S. é uma tarefa do Workspace ligado ao funil do lead.
// A tarefa nasce numa transação só de escritas, com a linha da proposta travada (idempotência,
// D-2). Conta a receber, lead ganho e avisos rodam depois do commit, sem derrubar a aprovação.

export interface ApproveActor {
  id: string;
  name: string;
  email: string;
  image?: string | null;
}

export type ApprovalWarning = "no_payment_access" | "receivable_failed" | "lead_update_failed" | "notify_failed";

export interface ApproveQuoteResult {
  actionId: string;
  workspaceId: string;
  isNew: boolean;
  receivableEntryId: string | null;
  warnings: ApprovalWarning[];
}

const APPROVABLE_STATUSES = new Set(["RASCUNHO", "ENVIADA", "VISUALIZADA", "APROVADA"]);

/** "AAAA-MM-DD" → meio-dia em Brasília: a data não pula de dia em nenhum fuso do Brasil. */
export function toServiceDate(dateKey: string): Date {
  return new Date(`${dateKey}T12:00:00-03:00`);
}

async function loadProposalForApproval(organizationId: string, proposalId: string) {
  return prisma.forgeProposal.findFirst({
    where: { id: proposalId, organizationId },
    select: {
      id: true,
      number: true,
      title: true,
      description: true,
      status: true,
      publicToken: true,
      responsibleId: true,
      participants: true,
      discount: true,
      discountType: true,
      executionDueDate: true,
      serviceOrderActionId: true,
      client: { select: { id: true, name: true, trackingId: true, statusId: true, currentAction: true } },
      products: {
        orderBy: { order: "asc" },
        select: {
          quantity: true,
          unitValue: true,
          discount: true,
          dueDate: true,
          product: { select: { name: true, unit: true } },
        },
      },
    },
  });
}

type LoadedProposal = NonNullable<Awaited<ReturnType<typeof loadProposalForApproval>>>;

function toServiceOrderItems(proposal: LoadedProposal): ServiceOrderItem[] {
  return proposal.products.map((line) => ({
    name: line.product.name,
    unit: line.product.unit,
    quantity: Number(line.quantity),
    dueDate: line.dueDate,
  }));
}

function saleTotalCents(proposal: LoadedProposal): number {
  const summary = summarizeQuote(
    proposal.products.map((line) => ({
      kind: "SERVICE" as const,
      quantity: Number(line.quantity),
      unitCost: null,
      unitPrice: Number(line.unitValue),
      discount: Number(line.discount ?? 0),
    })),
    proposal.discount && proposal.discountType ? { type: proposal.discountType, value: Number(proposal.discount) } : null,
  );
  return Math.round(summary.price * 100);
}

async function createApprovalReceivable(params: {
  organizationId: string;
  actor: ApproveActor;
  proposal: LoadedProposal;
  serviceDueDate: Date;
  warnings: ApprovalWarning[];
}): Promise<string | null> {
  const { organizationId, actor, proposal } = params;
  const client = proposal.client;
  if (!client) return null;
  const documentNumber = buildServiceOrderDocument(proposal.number);
  try {
    const existing = await prisma.paymentEntry.findFirst({
      where: { organizationId, type: "RECEIVABLE", documentNumber, status: { not: "CANCELLED" } },
      select: { id: true },
    });
    if (existing) return existing.id;

    const access = await ensureOrgOwnerPaymentAccess(actor, organizationId);
    if (!access?.isAuthorized) {
      params.warnings.push("no_payment_access");
      return null;
    }
    const amount = saleTotalCents(proposal);
    if (amount <= 0) return null;
    const { accountId, categoryId } = await resolveDefaultReceivableTargets(organizationId);
    const [entry] = await createPaymentEntryRecord({
      organizationId,
      actor,
      input: {
        type: "RECEIVABLE",
        description: `${documentNumber} - ${client.name}`.slice(0, 250),
        amount,
        dueDate: params.serviceDueDate.toISOString().slice(0, 10),
        trackingId: client.trackingId,
        leadId: client.id,
        accountId,
        categoryId,
        documentNumber,
        notes: `Gerada ao aprovar o orçamento nº ${proposal.number} (${proposal.title}).`,
      },
    });
    return entry.id;
  } catch (error) {
    console.error("[forge/approve] receivable_failed", { proposalId: proposal.id, error });
    params.warnings.push("receivable_failed");
    return null;
  }
}

async function markLeadAsWon(proposal: LoadedProposal, warnings: ApprovalWarning[]) {
  const client = proposal.client;
  if (!client) return;
  try {
    const isAlreadyWon = client.currentAction === LeadAction.WON;
    await prisma.lead.update({
      where: { id: client.id },
      data: {
        // `Lead.amount` é guardado em centavos (spec 0074).
        amount: saleTotalCents(proposal),
        ...(isAlreadyWon ? {} : { currentAction: LeadAction.WON, closedAt: new Date() }),
      },
    });
    if (!isAlreadyWon) {
      await publishLeadClosed({ leadId: client.id, trackingId: client.trackingId, statusId: client.statusId, outcome: "WON" });
    }
  } catch (error) {
    console.error("[forge/approve] lead_update_failed", { proposalId: proposal.id, error });
    warnings.push("lead_update_failed");
  }
}

export async function approveQuote(params: {
  organizationId: string;
  actor: ApproveActor;
  proposalId: string;
  /** "AAAA-MM-DD". Obrigatório quando o orçamento ainda não tem prazo do serviço (RF-3). */
  executionDueDate?: string;
}): Promise<ApproveQuoteResult> {
  const { organizationId, actor } = params;
  const proposal = await loadProposalForApproval(organizationId, params.proposalId);
  if (!proposal) throw new ORPCError("NOT_FOUND", { message: "Orçamento não encontrado." });
  if (!APPROVABLE_STATUSES.has(proposal.status)) {
    throw new ORPCError("BAD_REQUEST", { message: "Este orçamento não pode mais ser aprovado (pago, expirado ou cancelado)." });
  }
  const client = proposal.client;
  if (!client) throw new ORPCError("BAD_REQUEST", { message: "Escolha o cliente do orçamento antes de aprovar." });

  const serviceDueDate = params.executionDueDate ? toServiceDate(params.executionDueDate) : proposal.executionDueDate;
  if (!serviceDueDate) {
    throw new ORPCError("BAD_REQUEST", { message: "Informe o prazo do serviço para aprovar.", data: { reason: "needs_due_date" } });
  }

  const target = await resolveLeadWorkspaceTarget({ organizationId, trackingId: client.trackingId });
  if (!target.isResolved && !proposal.serviceOrderActionId) {
    throw new ORPCError("BAD_REQUEST", {
      message: target.reason === "no_workspace"
        ? "Ligue um Workspace a este funil para receber as O.S. (Workspace → Configurações → Tracking conectado)."
        : NO_COLUMN_MESSAGE,
      data: { reason: target.reason, fallbackMessage: NO_WORKSPACE_MESSAGE },
    });
  }

  const previousStatus = proposal.status;
  const participantIds = [...new Set([actor.id, ...proposal.participants])];
  const subtasks = buildSubtasks(toServiceOrderItems(proposal), serviceDueDate);

  const outcome = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "forge_proposals" WHERE id = ${proposal.id} FOR UPDATE`;
    const locked = await tx.forgeProposal.findUniqueOrThrow({
      where: { id: proposal.id },
      select: { serviceOrderActionId: true, serviceOrderAction: { select: { id: true, workspaceId: true } } },
    });
    if (locked.serviceOrderAction) {
      await tx.forgeProposal.update({
        where: { id: proposal.id },
        data: { status: "APROVADA", executionDueDate: serviceDueDate },
      });
      return { actionId: locked.serviceOrderAction.id, workspaceId: locked.serviceOrderAction.workspaceId, isNew: false };
    }
    if (!target.isResolved) throw new ORPCError("BAD_REQUEST", { message: NO_WORKSPACE_MESSAGE });

    const action = await tx.action.create({
      data: {
        title: buildServiceOrderTitle(proposal),
        description: proposal.description ?? undefined,
        priority: "MEDIUM",
        dueDate: serviceDueDate,
        endDate: serviceDueDate,
        workspaceId: target.workspaceId,
        columnId: target.columnId,
        order: target.order,
        organizationId,
        trackingId: client.trackingId,
        leadId: client.id,
        createdBy: actor.id,
        links: [{ title: `Orçamento nº ${proposal.number}`, url: `/forge?tab=quotes&quote=${proposal.id}` }],
        responsibles: { create: [{ userId: proposal.responsibleId }] },
        participants: { create: participantIds.map((userId) => ({ userId })) },
        subActions: { create: subtasks.map((subtask) => ({ title: subtask.title, finishDate: subtask.finishDate, order: subtask.order })) },
      },
      select: { id: true, workspaceId: true },
    });
    await tx.forgeProposal.update({
      where: { id: proposal.id },
      data: { status: "APROVADA", executionDueDate: serviceDueDate, serviceOrderActionId: action.id },
    });
    await recordLeadHistory({
      leadId: client.id,
      userId: actor.id,
      action: LeadAction.ACTIVE,
      notes: `Orçamento nº ${proposal.number} aprovado — O.S. criada`,
      tx,
    });
    return { actionId: action.id, workspaceId: action.workspaceId, isNew: true };
  });

  const warnings: ApprovalWarning[] = [];
  const receivableEntryId = await createApprovalReceivable({ organizationId, actor, proposal, serviceDueDate, warnings });
  await markLeadAsWon(proposal, warnings);

  if (outcome.isNew) {
    try {
      await notifyNewTask({
        actionId: outcome.actionId,
        title: buildServiceOrderTitle(proposal),
        workspaceId: outcome.workspaceId,
        organizationId,
        actorId: actor.id,
        actorName: actor.name,
        userIds: [proposal.responsibleId, ...participantIds],
      });
      if (await hasActionCreatedWorkflow(outcome.workspaceId)) {
        await sendWorkspaceWorkflowEvent({ trigger: "WS_ACTION_CREATED", workspaceId: outcome.workspaceId, actionId: outcome.actionId });
      }
    } catch (error) {
      console.error("[forge/approve] notify_failed", { proposalId: proposal.id, error });
      warnings.push("notify_failed");
    }
  }
  if (previousStatus !== "APROVADA") {
    emitProposalStatusWebhook({ proposalId: proposal.id, fromStatus: previousStatus, toStatus: "APROVADA", actorUserId: actor.id });
    await eventBus
      .publish("forge.proposal_status_changed", {
        proposalId: proposal.id,
        fromStatus: previousStatus,
        toStatus: "APROVADA",
        orgId: organizationId,
        leadId: client.id,
        responsibleId: proposal.responsibleId,
        amount: null,
      })
      .catch((error: unknown) => console.error("[forge/approve] status_event_failed", error));
  }

  return { ...outcome, receivableEntryId, warnings };
}

/** "Atualizar O.S. pelo orçamento" (RF-9): cria subtarefas novas e ajusta as abertas; nunca apaga. */
export async function syncServiceOrderFromQuote(params: { organizationId: string; proposalId: string }) {
  const proposal = await loadProposalForApproval(params.organizationId, params.proposalId);
  if (!proposal) throw new ORPCError("NOT_FOUND", { message: "Orçamento não encontrado." });
  if (!proposal.serviceOrderActionId || !proposal.executionDueDate) {
    throw new ORPCError("BAD_REQUEST", { message: "Este orçamento ainda não tem O.S. Clique em Aprovado." });
  }
  const action = await prisma.action.findFirst({
    where: { id: proposal.serviceOrderActionId, organizationId: params.organizationId },
    select: {
      id: true,
      workspaceId: true,
      subActions: { orderBy: { order: "asc" }, select: { id: true, title: true, isDone: true, finishDate: true } },
    },
  });
  if (!action) throw new ORPCError("NOT_FOUND", { message: "A O.S. deste orçamento foi apagada. Clique em Aprovado para criar de novo." });

  const plan = planServiceOrderSync({
    items: toServiceOrderItems(proposal),
    subtasks: action.subActions,
    serviceDueDate: proposal.executionDueDate,
  });
  await prisma.$transaction([
    prisma.action.update({
      where: { id: action.id },
      data: { dueDate: proposal.executionDueDate, endDate: proposal.executionDueDate },
    }),
    ...plan.toUpdate.map((subtask) =>
      prisma.subActions.update({ where: { id: subtask.id }, data: { title: subtask.title, finishDate: subtask.finishDate } }),
    ),
    ...(plan.toCreate.length > 0
      ? [prisma.subActions.createMany({ data: plan.toCreate.map((subtask) => ({ actionId: action.id, ...subtask })) })]
      : []),
  ]);
  return { actionId: action.id, workspaceId: action.workspaceId, createdCount: plan.toCreate.length, updatedCount: plan.toUpdate.length };
}
