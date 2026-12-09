import "server-only";
import type { ForgeContractStatus, ForgeProposalStatus } from "@/generated/prisma/enums";
import { emitWebhookEvent } from "@/modules/webhooks";
import type { WebhookEventType } from "@/modules/webhooks/domain/event-catalog";

// Status do Forge → evento do App Webhooks (spec 0175, etapa 2). "Visualizada" não sai: não é ação de ninguém.

const PROPOSAL_EVENT_BY_STATUS: Partial<Record<ForgeProposalStatus, WebhookEventType>> = {
  ENVIADA: "proposal.sent",
  APROVADA: "proposal.approved",
  PAGA: "proposal.paid",
  EXPIRADA: "proposal.expired",
  CANCELADA: "proposal.cancelled",
};

const CONTRACT_EVENT_BY_STATUS: Partial<Record<ForgeContractStatus, WebhookEventType>> = {
  ENCERRADO: "contract.ended",
  CANCELADO: "contract.cancelled",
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
