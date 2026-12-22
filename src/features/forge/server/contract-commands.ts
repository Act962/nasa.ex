import "server-only";
import { ORPCError } from "@orpc/server";
import { randomUUID } from "crypto";
import type { Prisma } from "@/generated/prisma/client";
import prisma from "@/lib/prisma";
import { emitContractStatusWebhook } from "./forge-webhooks";
import { chargeStarsByAction } from "@/features/stars/lib/charge-by-action";
import { applyContractEvent } from "./proposal-event-rules";
import { withSequentialNumber } from "./sequential-number";

// Criar e editar contrato: usados pela tela (rotas oRPC) e pelo MCP (spec 0158, D-1).

/** Proposta, modelo e lead precisam ser da empresa: um id de fora é recusado. Devolve o cliente da proposta. */
async function assertContractReferences(
  organizationId: string,
  references: { proposalId?: string | null; templateId?: string | null; leadId?: string | null },
) {
  const [proposal, template, lead] = await Promise.all([
    references.proposalId ? prisma.forgeProposal.findFirst({ where: { id: references.proposalId, organizationId }, select: { id: true, clientId: true } }) : null,
    references.templateId ? prisma.forgeContractTemplate.findFirst({ where: { id: references.templateId, organizationId }, select: { id: true } }) : null,
    references.leadId ? prisma.lead.findFirst({ where: { id: references.leadId, tracking: { organizationId } }, select: { id: true } }) : null,
  ]);
  if (references.proposalId && !proposal) throw new ORPCError("BAD_REQUEST", { message: "Proposta não encontrada nesta empresa." });
  if (references.templateId && !template) throw new ORPCError("BAD_REQUEST", { message: "Modelo de contrato não encontrado nesta empresa." });
  if (references.leadId && !lead) throw new ORPCError("BAD_REQUEST", { message: "Cliente não encontrado nesta empresa." });
  return { proposalClientId: proposal?.clientId ?? null };
}

export interface ContractClientData {
  name?: string | null;
  document?: string | null;
  email?: string | null;
  phone?: string | null;
  address?: string | null;
  contactName?: string | null;
}

export interface StoredSigner {
  name: string;
  email: string;
  whatsapp?: string;
  token: string;
  signed_at: string | null;
  sign_method?: string;
}

export interface IncomingSigner {
  name: string;
  email: string;
  whatsapp?: string;
  token?: string;
  signed_at?: string | null;
  sign_method?: string;
}

export async function createForgeContractRecord(params: {
  organizationId: string;
  userId: string;
  input: {
    proposalId?: string;
    /** Cliente do contrato. Sem ele, vale o cliente da proposta. */
    leadId?: string | null;
    startDate: string;
    endDate: string;
    value: string;
    templateId?: string;
    content?: string;
    signers: { name: string; email: string; whatsapp?: string }[];
    clientData?: ContractClientData | null;
  };
}) {
  const { organizationId, userId, input } = params;
  const { proposalClientId } = await assertContractReferences(organizationId, {
    proposalId: input.proposalId,
    templateId: input.templateId,
    leadId: input.leadId,
  });
  const contract = await withSequentialNumber((isolationLevel) => prisma.$transaction(async (tx) => {
    const last = await tx.forgeContract.findFirst({ where: { organizationId }, orderBy: { number: "desc" }, select: { number: true } });
    return tx.forgeContract.create({
      data: {
        organizationId,
        proposalId: input.proposalId,
        leadId: input.leadId ?? proposalClientId,
        number: (last?.number ?? 0) + 1,
        startDate: new Date(input.startDate),
        endDate: new Date(input.endDate),
        value: input.value,
        templateId: input.templateId,
        content: input.content,
        signers: input.signers.map((signer) => ({ ...signer, signed_at: null, token: randomUUID() })),
        clientData: (input.clientData ?? undefined) as Prisma.InputJsonValue | undefined,
        createdById: userId,
      },
      select: { id: true, number: true },
    });
  }, { isolationLevel }));

  await chargeStarsByAction(organizationId, "forge_contract_create", {
    userId,
    description: `Gerou contrato #${contract.number}`,
    appSlug: "forge",
  });
  await applyContractEvent({ contractId: contract.id, event: "CONTRACT_CREATED", actorId: userId });

  return contract;
}

/** Assinatura já feita nunca é sobrescrita: o token casa o assinante antigo e mantém `signed_at`. */
export function normalizeSigners(incoming: IncomingSigner[], existing: StoredSigner[]): StoredSigner[] {
  const byToken = new Map(existing.map((signer) => [signer.token, signer]));
  return incoming.map((signer) => {
    const previous = signer.token ? byToken.get(signer.token) : undefined;
    if (previous) {
      return { name: signer.name, email: signer.email, whatsapp: signer.whatsapp, token: previous.token, signed_at: previous.signed_at, sign_method: previous.sign_method };
    }
    return { name: signer.name, email: signer.email, whatsapp: signer.whatsapp, token: signer.token ?? randomUUID(), signed_at: null };
  });
}

export function readSigners(signers: unknown): StoredSigner[] {
  return Array.isArray(signers) ? (signers as StoredSigner[]) : [];
}

export async function updateForgeContractRecord(params: {
  organizationId: string;
  /** Quem mudou: não recebe o aviso do próprio cancelamento. */
  actorId?: string | null;
  input: {
    id: string;
    leadId?: string | null;
    startDate?: string;
    endDate?: string;
    value?: string;
    status?: string;
    templateId?: string | null;
    content?: string | null;
    signers?: IncomingSigner[];
    clientData?: ContractClientData | null;
  };
}) {
  const { organizationId, input } = params;
  await assertContractReferences(organizationId, { templateId: input.templateId, leadId: input.leadId });
  const existing = await prisma.forgeContract.findUnique({ where: { id: input.id, organizationId }, select: { signers: true, status: true } });
  if (!existing) throw new ORPCError("NOT_FOUND", { message: "Contrato não encontrado" });

  const existingSigners = readSigners(existing.signers);
  const anySigned = existingSigners.some((signer) => signer.signed_at);
  const allSigned = anySigned && existingSigners.every((signer) => signer.signed_at);
  // Assinado por todos: só a situação muda (encerrar ou cancelar um contrato ativo).
  const changesOnlyStatus = Object.entries(input).every(
    ([field, value]) => field === "id" || field === "status" || field === "leadId" || value === undefined,
  );
  if (allSigned && !changesOnlyStatus) {
    throw new ORPCError("FORBIDDEN", { message: "Contrato finalizado não pode ser editado; só a situação pode mudar (ENCERRADO ou CANCELADO)." });
  }

  // Depois da primeira assinatura o texto fica congelado: dados do cliente e modelo também mudariam o que foi assinado (spec 0189, RF-8).
  const blockedFieldChanged =
    input.content !== undefined ||
    input.signers !== undefined ||
    input.value !== undefined ||
    input.startDate !== undefined ||
    input.clientData !== undefined ||
    input.templateId !== undefined;
  if (anySigned && blockedFieldChanged) {
    throw new ORPCError("FORBIDDEN", { message: "Edição limitada — algum assinante já assinou. Apenas data de término pode ser alterada." });
  }

  // Só quem efetivamente muda para Cancelado dispara o aviso: dois cliques não avisam duas vezes. Na mesma transação
  // da edição: se ela falhar, o contrato não fica cancelado sem aviso.
  const isCancelingNow = await prisma.$transaction(async (tx) => {
    const isClaimed =
      input.status === "CANCELADO" &&
      (await tx.forgeContract.updateMany({ where: { id: input.id, organizationId, status: { not: "CANCELADO" } }, data: { status: "CANCELADO" } }))
        .count === 1;
    await tx.forgeContract.update({
      where: { id: input.id, organizationId },
      data: {
        leadId: input.leadId,
        startDate: input.startDate ? new Date(input.startDate) : undefined,
        endDate: input.endDate ? new Date(input.endDate) : undefined,
        value: input.value,
        status: input.status as never,
        templateId: input.templateId,
        content: input.content,
        signers: input.signers ? (normalizeSigners(input.signers, existingSigners) as unknown as Prisma.InputJsonValue) : undefined,
        clientData: input.clientData === undefined ? undefined : ((input.clientData ?? undefined) as Prisma.InputJsonValue | undefined),
      },
    });
    return isClaimed;
  });
  if (isCancelingNow) await applyContractEvent({ contractId: input.id, event: "CONTRACT_CANCELED", actorId: params.actorId });
  if (input.status) emitContractStatusWebhook({ contractId: input.id, fromStatus: existing.status, toStatus: input.status, actorUserId: params.actorId });
}
