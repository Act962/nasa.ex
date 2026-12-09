import "server-only";
import type { ForgeContractStatus, ForgeProposalStatus } from "@/generated/prisma/enums";
import type { ForgeEventKey } from "@/features/forge/lib/proposal-events";
import { emitWebhookEvent } from "@/modules/webhooks";
import type { WebhookEventType } from "@/modules/webhooks/domain/event-catalog";

// Forge → App Webhooks (spec 0176). Os acontecimentos com aviso (enviada, aberta, aceita, recusada, contrato gerado,
// assinado e cancelado) saem do ponto central `applyProposalEvent`/`applyContractEvent`; aqui ficam só as mudanças
// de situação que não passam por ele.

const WEBHOOK_EVENT_BY_FORGE_EVENT: Record<ForgeEventKey, WebhookEventType> = {
  SENT: "proposal.sent",
  VIEWED: "proposal.viewed",
  ACCEPTED: "proposal.accepted",
  REJECTED: "proposal.rejected",
  CONTRACT_CREATED: "contract.created",
  SIGNED: "contract.signed",
  CONTRACT_CANCELED: "contract.cancelled",
};

export function emitForgeEventWebhook(params: {
  subjectId: string;
  event: ForgeEventKey;
  actorUserId?: string | null;
  rejectReason?: string | null;
}): void {
  emitWebhookEvent({
    type: WEBHOOK_EVENT_BY_FORGE_EVENT[params.event],
    subjectId: params.subjectId,
    actorUserId: params.actorUserId ?? null,
    change: params.event === "REJECTED" ? { reason: params.rejectReason ?? null } : undefined,
  });
}

const PROPOSAL_EVENT_BY_STATUS: Partial<Record<ForgeProposalStatus, WebhookEventType>> = {
  APROVADA: "proposal.approved",
  PAGA: "proposal.paid",
  EXPIRADA: "proposal.expired",
  CANCELADA: "proposal.cancelled",
};

const CONTRACT_EVENT_BY_STATUS: Partial<Record<ForgeContractStatus, WebhookEventType>> = {
  ENCERRADO: "contract.ended",
};

export function emitProposalStatusWebhook(params: {
  proposalId: string;
  fromStatus: string | null;
  toStatus: string;
  actorUserId?: string | null;
}): void {
  if (params.fromStatus === params.toStatus) return;
  const type = PROPOSAL_EVENT_BY_STATUS[params.toStatus as ForgeProposalStatus];
  if (!type) return;
  emitWebhookEvent({
    type,
    subjectId: params.proposalId,
    actorUserId: params.actorUserId ?? null,
    change: { fromStatus: params.fromStatus, toStatus: params.toStatus },
  });
}

export function emitContractStatusWebhook(params: {
  contractId: string;
  fromStatus: string | null;
  toStatus: string;
  actorUserId?: string | null;
}): void {
  if (params.fromStatus === params.toStatus) return;
  const type = CONTRACT_EVENT_BY_STATUS[params.toStatus as ForgeContractStatus];
  if (!type) return;
  emitWebhookEvent({
    type,
    subjectId: params.contractId,
    actorUserId: params.actorUserId ?? null,
    change: { fromStatus: params.fromStatus, toStatus: params.toStatus },
  });
}
