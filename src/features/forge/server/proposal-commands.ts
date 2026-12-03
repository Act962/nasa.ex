import "server-only";
import { Prisma } from "@/generated/prisma/client";
import prisma from "@/lib/prisma";
import { eventBus } from "@/features/alerts/lib/event-bus";
import { chargeStarsByAction } from "@/features/stars/lib/charge-by-action";
import { runProposalPaidEffects } from "./proposal-paid-effects";

// Criar e editar proposta: usados pela tela (rotas oRPC) e pelo MCP (spec 0158, D-1).

export interface ProposalLineInput {
  productId: string;
  quantity: string;
  unitValue: string;
  discount?: string;
  description?: string;
  order: number;
}

export interface CreateProposalInput {
  title: string;
  clientId?: string;
  responsibleId: string;
  participants: string[];
  validUntil?: string;
  description?: string;
  discount?: string;
  discountType?: "PERCENTUAL" | "FIXO";
  paymentLink?: string;
  paymentGateway?: string;
  headerConfig?: Record<string, unknown>;
  products: ProposalLineInput[];
}

const strOrNull = (value?: string | null) => (value && value.trim() !== "" ? value : null);
const strOrUndef = (value?: string | null) => (value && value.trim() !== "" ? value : undefined);

function toLineData(line: ProposalLineInput) {
  return {
    productId: line.productId,
    quantity: line.quantity && line.quantity.trim() !== "" ? line.quantity : "1",
    unitValue: line.unitValue && line.unitValue.trim() !== "" ? line.unitValue : "0",
    discount: strOrNull(line.discount),
    description: strOrNull(line.description),
    order: line.order,
  };
}

const hasProduct = (line: ProposalLineInput) => Boolean(line.productId && line.productId.trim() !== "");

export async function createForgeProposalRecord(params: { organizationId: string; userId: string; input: CreateProposalInput }) {
  const { organizationId, userId, input } = params;
  // Número sequencial por empresa, dentro da transação.
  const proposal = await prisma.$transaction(async (tx) => {
    const last = await tx.forgeProposal.findFirst({ where: { organizationId }, orderBy: { number: "desc" }, select: { number: true } });
    return tx.forgeProposal.create({
      data: {
        organizationId,
        title: input.title,
        number: (last?.number ?? 0) + 1,
        clientId: strOrNull(input.clientId),
        responsibleId: input.responsibleId,
        participants: input.participants,
        validUntil: input.validUntil && input.validUntil.trim() !== "" ? new Date(input.validUntil) : null,
        description: strOrNull(input.description),
        discount: strOrNull(input.discount),
        discountType: strOrUndef(input.discountType) as never,
        paymentLink: strOrNull(input.paymentLink),
        paymentGateway: strOrUndef(input.paymentGateway) as never,
        headerConfig: (input.headerConfig ?? {}) as Prisma.InputJsonValue,
        createdById: userId,
        products: { create: input.products.filter(hasProduct).map(toLineData) },
      },
      select: { id: true, number: true },
    });
  });

  await chargeStarsByAction(organizationId, "forge_proposal_create", {
    userId,
    description: `Criou proposta "${input.title}"`,
    appSlug: "forge",
  });

  return proposal;
}

export interface UpdateProposalInput {
  id: string;
  title?: string;
  clientId?: string | null;
  responsibleId?: string;
  participants?: string[];
  validUntil?: string | null;
  description?: string | null;
  discount?: string | null;
  discountType?: "PERCENTUAL" | "FIXO" | null;
  paymentLink?: string | null;
  paymentGateway?: string | null;
  headerConfig?: Record<string, unknown>;
  status?: string;
  /** Troca a lista inteira de itens. */
  products?: ProposalLineInput[];
}

export async function updateForgeProposalRecord(params: { organizationId: string; userId: string; input: UpdateProposalInput }) {
  const { organizationId, userId, input } = params;
  const optionalStr = (value?: string | null) => (value !== undefined ? strOrNull(value) : undefined);

  // Status anterior: o alerta de mudança de status só sai se ele mudou de fato.
  const previous = await prisma.forgeProposal.findUnique({
    where: { id: input.id, organizationId },
    select: { status: true, responsibleId: true, client: { select: { id: true } } },
  });

  await prisma.$transaction(async (tx) => {
    await tx.forgeProposal.update({
      where: { id: input.id, organizationId },
      data: {
        title: input.title,
        clientId: input.clientId !== undefined ? strOrNull(input.clientId) : undefined,
        responsibleId: input.responsibleId,
        participants: input.participants,
        validUntil:
          input.validUntil !== undefined ? (input.validUntil && input.validUntil.trim() !== "" ? new Date(input.validUntil) : null) : undefined,
        description: optionalStr(input.description),
        discount: optionalStr(input.discount),
        discountType: input.discountType !== undefined ? (strOrUndef(input.discountType) as never) : undefined,
        paymentLink: optionalStr(input.paymentLink),
        paymentGateway: input.paymentGateway !== undefined ? (strOrUndef(input.paymentGateway) as never) : undefined,
        headerConfig: input.headerConfig !== undefined ? (input.headerConfig as Prisma.InputJsonValue) : undefined,
        status: strOrUndef(input.status) as never,
        // Data do recibo (spec 0148): só na primeira vez que vira PAGA.
        paidAt: input.status === "PAGA" && previous?.status !== "PAGA" ? new Date() : undefined,
      },
    });
    if (input.products !== undefined) {
      await tx.forgeProposalProduct.deleteMany({ where: { proposalId: input.id } });
      const lines = input.products.filter(hasProduct);
      if (lines.length > 0) {
        await tx.forgeProposalProduct.createMany({ data: lines.map((line) => ({ proposalId: input.id, ...toLineData(line) })) });
      }
    }
  });

  // Enviar ao cliente cobra Stars (regra global `forge_proposal_send`).
  if (input.status === "ENVIADA") {
    await chargeStarsByAction(organizationId, "forge_proposal_send", { userId, description: "Enviou proposta ao cliente", appSlug: "forge" });
  }

  if (input.status && previous && previous.status !== input.status) {
    await eventBus.publish("forge.proposal_status_changed", {
      proposalId: input.id,
      fromStatus: previous.status,
      toStatus: input.status,
      orgId: organizationId,
      leadId: previous.client?.id ?? null,
      responsibleId: previous.responsibleId ?? null,
      amount: null,
    });
  }

  // Proposta paga: onboarding de agência + pontos, Star Friends e métricas do lead.
  if (input.status === "PAGA") {
    const updated = await prisma.forgeProposal.findUnique({
      where: { id: input.id, organizationId },
      select: { id: true, organizationId: true, clientId: true, orgProjectId: true, responsibleId: true },
    });
    if (updated) await runProposalPaidEffects(updated, { withOnboarding: true });
  }
}
