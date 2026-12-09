import "server-only";
import { ORPCError } from "@orpc/server";
import { randomUUID } from "crypto";
import type { Prisma } from "@/generated/prisma/client";
import prisma from "@/lib/prisma";
import { emitWebhookEvent } from "@/modules/webhooks";
import { emitContractStatusWebhook } from "./forge-webhooks";
import { chargeStarsByAction } from "@/features/stars/lib/charge-by-action";
import { withSequentialNumber } from "./sequential-number";

// Criar e editar contrato: usados pela tela (rotas oRPC) e pelo MCP (spec 0158, D-1).

/** Proposta e modelo precisam ser da empresa: um id de fora é recusado. */
async function assertContractReferences(organizationId: string, references: { proposalId?: string | null; templateId?: string | null }) {
  const [proposal, template] = await Promise.all([
    references.proposalId ? prisma.forgeProposal.findFirst({ where: { id: references.proposalId, organizationId }, select: { id: true } }) : null,
    references.templateId ? prisma.forgeContractTemplate.findFirst({ where: { id: references.templateId, organizationId }, select: { id: true } }) : null,
  ]);
  if (references.proposalId && !proposal) throw new ORPCError("BAD_REQUEST", { message: "Proposta não encontrada nesta empresa." });
  if (references.templateId && !template) throw new ORPCError("BAD_REQUEST", { message: "Modelo de contrato não encontrado nesta empresa." });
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
  await assertContractReferences(organizationId, { proposalId: input.proposalId, templateId: input.templateId });
  const contract = await withSequentialNumber((isolationLevel) => prisma.$transaction(async (tx) => {
    const last = await tx.forgeContract.findFirst({ where: { organizationId }, orderBy: { number: "desc" }, select: { number: true } });
    return tx.forgeContract.create({
      data: {
        organizationId,
        proposalId: input.proposalId,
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
  emitWebhookEvent({ type: "contract.created", subjectId: contract.id, actorUserId: userId });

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
  input: {
    id: string;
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
  await assertContractReferences(organizationId, { templateId: input.templateId });
  const existing = await prisma.forgeContract.findUnique({ where: { id: input.id, organizationId }, select: { signers: true, status: true } });
  if (!existing) throw new ORPCError("NOT_FOUND", { message: "Contrato não encontrado" });

  const existingSigners = readSigners(existing.signers);
  const anySigned = existingSigners.some((signer) => signer.signed_at);
  const allSigned = anySigned && existingSigners.every((signer) => signer.signed_at);
  // Assinado por todos: só a situação muda (encerrar ou cancelar um contrato ativo).
  const changesOnlyStatus = Object.entries(input).every(([field, value]) => field === "id" || field === "status" || value === undefined);
  if (allSigned && !changesOnlyStatus) {
    throw new ORPCError("FORBIDDEN", { message: "Contrato finalizado não pode ser editado; só a situação pode mudar (ENCERRADO ou CANCELADO)." });
  }

  const blockedFieldChanged = input.content !== undefined || input.signers !== undefined || input.value !== undefined || input.startDate !== undefined;
  if (anySigned && blockedFieldChanged) {
    throw new ORPCError("FORBIDDEN", { message: "Edição limitada — algum assinante já assinou. Apenas data de término pode ser alterada." });
  }

  await prisma.forgeContract.update({
    where: { id: input.id, organizationId },
    data: {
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
  if (input.status) emitContractStatusWebhook({ contractId: input.id, fromStatus: existing.status, toStatus: input.status });
}
