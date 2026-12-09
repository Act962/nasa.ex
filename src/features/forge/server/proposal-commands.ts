import "server-only";
import { ORPCError } from "@orpc/server";
import { Prisma } from "@/generated/prisma/client";
import prisma from "@/lib/prisma";
import { emitWebhookEvent } from "@/modules/webhooks";
import { emitProposalStatusWebhook } from "./forge-webhooks";
import { eventBus } from "@/features/alerts/lib/event-bus";
import { chargeStarsByAction } from "@/features/stars/lib/charge-by-action";
import { runProposalPaidEffects } from "./proposal-paid-effects";
import { applyProposalEvent } from "./proposal-event-rules";
import { withSequentialNumber } from "./sequential-number";

// Criar e editar proposta: usados pela tela (rotas oRPC) e pelo MCP (spec 0158, D-1).

export interface ProposalLineInput {
  productId: string;
  quantity: string;
  unitValue: string;
  discount?: string;
  description?: string;
  order: number;
  /** Custo por unidade (spec 0161). Ausente na edição = mantém o custo que a linha já tinha. */
  unitCost?: string | null;
  /** Prazo do item, "AAAA-MM-DD" (spec 0162). */
  dueDate?: string | null;
}

/** "AAAA-MM-DD" → meio-dia em Brasília, para a data não pular de dia. */
const toServiceDateOrNull = (dateKey?: string | null) => (dateKey && dateKey.trim() !== "" ? new Date(`${dateKey.slice(0, 10)}T12:00:00-03:00`) : null);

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
  /** Falso = o cliente vê só o valor final (spec 0161, RF-14). */
  showItemPricesToClient?: boolean;
  /** Prazo do serviço completo, "AAAA-MM-DD" (spec 0162). */
  executionDueDate?: string | null;
  /** Modelo do contrato do aceite e vigência em meses (spec 0159). */
  contractTemplateId?: string | null;
  contractMonths?: number | null;
  products: ProposalLineInput[];
}

const strOrNull = (value?: string | null) => (value && value.trim() !== "" ? value : null);
const strOrUndef = (value?: string | null) => (value && value.trim() !== "" ? value : undefined);

interface PreviousLineValues {
  unitCost: string | null;
  dueDate: Date | null;
}

function toLineData(line: ProposalLineInput, previous?: PreviousLineValues) {
  const unitCost = line.unitCost !== undefined ? strOrNull(line.unitCost) : (previous?.unitCost ?? null);
  const dueDate = line.dueDate !== undefined ? toServiceDateOrNull(line.dueDate) : (previous?.dueDate ?? null);
  return {
    unitCost,
    dueDate,
    productId: line.productId,
    quantity: line.quantity && line.quantity.trim() !== "" ? line.quantity : "1",
    unitValue: line.unitValue && line.unitValue.trim() !== "" ? line.unitValue : "0",
    discount: strOrNull(line.discount),
    description: strOrNull(line.description),
    order: line.order,
  };
}

const hasProduct = (line: ProposalLineInput) => Boolean(line.productId && line.productId.trim() !== "");

/** Status em que a proposta já foi enviada ao cliente: voltar a ENVIADA não cobra o envio de novo. */
const ALREADY_SENT_STATUSES = new Set(["ENVIADA", "VISUALIZADA", "APROVADA", "PAGA"]);

/** Cliente (lead), responsável, participantes e produtos precisam ser da empresa: um id de fora é recusado. */
async function assertProposalReferences(
  organizationId: string,
  references: { clientId?: string | null; userIds: string[]; productIds: string[]; contractTemplateId?: string | null },
) {
  const userIds = [...new Set(references.userIds.filter(Boolean))];
  const productIds = [...new Set(references.productIds.filter(Boolean))];
  const [lead, members, products] = await Promise.all([
    references.clientId ? prisma.lead.findFirst({ where: { id: references.clientId, tracking: { organizationId } }, select: { id: true } }) : null,
    userIds.length ? prisma.member.findMany({ where: { organizationId, userId: { in: userIds } }, select: { userId: true } }) : [],
    productIds.length ? prisma.forgeProduct.findMany({ where: { organizationId, id: { in: productIds } }, select: { id: true } }) : [],
  ]);
  if (references.clientId && !lead) throw new ORPCError("BAD_REQUEST", { message: "Cliente (lead) não encontrado nesta empresa." });
  if (members.length !== userIds.length) throw new ORPCError("BAD_REQUEST", { message: "Responsável ou participante não é membro desta empresa." });
  if (products.length !== productIds.length) throw new ORPCError("BAD_REQUEST", { message: "Produto não encontrado nesta empresa." });
  if (references.contractTemplateId) {
    const template = await prisma.forgeContractTemplate.findFirst({
      where: { id: references.contractTemplateId, organizationId },
      select: { id: true },
    });
    if (!template) throw new ORPCError("BAD_REQUEST", { message: "Modelo de contrato não encontrado nesta empresa." });
  }
}

export async function createForgeProposalRecord(params: { organizationId: string; userId: string; input: CreateProposalInput }) {
  const { organizationId, userId, input } = params;
  await assertProposalReferences(organizationId, {
    clientId: strOrNull(input.clientId),
    userIds: [input.responsibleId, ...input.participants],
    productIds: input.products.filter(hasProduct).map((line) => line.productId),
    contractTemplateId: strOrNull(input.contractTemplateId),
  });
  const proposal = await withSequentialNumber((isolationLevel) => prisma.$transaction(async (tx) => {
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
        showItemPricesToClient: input.showItemPricesToClient ?? true,
        executionDueDate: toServiceDateOrNull(input.executionDueDate),
        contractTemplateId: strOrNull(input.contractTemplateId),
        contractMonths: input.contractMonths ?? null,
        createdById: userId,
        products: { create: input.products.filter(hasProduct).map((line) => toLineData(line)) },
      },
      select: { id: true, number: true },
    });
  }, { isolationLevel }));

  await chargeStarsByAction(organizationId, "forge_proposal_create", {
    userId,
    description: `Criou proposta "${input.title}"`,
    appSlug: "forge",
  });
  emitWebhookEvent({ type: "proposal.created", subjectId: proposal.id, actorUserId: userId });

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
  contractTemplateId?: string | null;
  contractMonths?: number | null;
  status?: string;
  showItemPricesToClient?: boolean;
  executionDueDate?: string | null;
  /** Troca a lista inteira de itens. */
  products?: ProposalLineInput[];
}

export async function updateForgeProposalRecord(params: {
  organizationId: string;
  userId: string;
  input: UpdateProposalInput;
  /** Quem chama já mandou o link ao cliente: o envio não repete a mensagem da regra "Proposta enviada". */
  isLinkAlreadySentToLead?: boolean;
}) {
  const { organizationId, userId, input } = params;
  const optionalStr = (value?: string | null) => (value !== undefined ? strOrNull(value) : undefined);
  await assertProposalReferences(organizationId, {
    clientId: input.clientId !== undefined ? strOrNull(input.clientId) : undefined,
    userIds: [...(input.responsibleId ? [input.responsibleId] : []), ...(input.participants ?? [])],
    productIds: (input.products ?? []).filter(hasProduct).map((line) => line.productId),
    contractTemplateId: input.contractTemplateId !== undefined ? strOrNull(input.contractTemplateId) : undefined,
  });

  // Status anterior: o alerta de mudança de status só sai se ele mudou de fato.
  const previous = await prisma.forgeProposal.findUnique({
    where: { id: input.id, organizationId },
    select: { status: true, responsibleId: true, client: { select: { id: true } } },
  });

  const isSendRequest = input.status === "ENVIADA" && !ALREADY_SENT_STATUSES.has(previous?.status ?? "");
  const finalClientId = input.clientId !== undefined ? strOrNull(input.clientId) : (previous?.client?.id ?? null);
  if (isSendRequest && !finalClientId) {
    throw new ORPCError("BAD_REQUEST", { message: "Escolha o cliente (lead) da proposta antes de enviar." });
  }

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
        contractTemplateId: input.contractTemplateId !== undefined ? strOrNull(input.contractTemplateId) : undefined,
        contractMonths: input.contractMonths,
        status: strOrUndef(input.status) as never,
        showItemPricesToClient: input.showItemPricesToClient,
        executionDueDate: input.executionDueDate !== undefined ? toServiceDateOrNull(input.executionDueDate) : undefined,
        // Data do recibo (spec 0148): só na primeira vez que vira PAGA.
        paidAt: input.status === "PAGA" && previous?.status !== "PAGA" ? new Date() : undefined,
      },
    });
    if (input.products !== undefined) {
      // Tela sem custo ou prazo (Propostas antiga, MCP) não manda esses campos: a linha mantém os que tinha.
      const previousLines = await tx.forgeProposalProduct.findMany({
        where: { proposalId: input.id },
        select: { productId: true, unitCost: true, dueDate: true },
        orderBy: { order: "asc" },
      });
      const previousValuesByProduct = new Map<string, PreviousLineValues>();
      for (const previousLine of previousLines) {
        if (!previousValuesByProduct.has(previousLine.productId)) {
          previousValuesByProduct.set(previousLine.productId, {
            unitCost: previousLine.unitCost?.toString() ?? null,
            dueDate: previousLine.dueDate,
          });
        }
      }
      await tx.forgeProposalProduct.deleteMany({ where: { proposalId: input.id } });
      const lines = input.products.filter(hasProduct);
      if (lines.length > 0) {
        await tx.forgeProposalProduct.createMany({
          data: lines.map((line) => ({ proposalId: input.id, ...toLineData(line, previousValuesByProduct.get(line.productId)) })),
        });
      }
    }
  });

  // Enviar ao cliente cobra Stars (regra global `forge_proposal_send`), só no primeiro envio: voltar a rascunho e
  // reenviar não cobra nem avisa de novo. O `where` com data vazia deixa uma requisição só ganhar.
  const isFirstSend =
    isSendRequest &&
    (
      await prisma.forgeProposal.updateMany({
        where: { id: input.id, organizationId, firstSentAt: null },
        data: { firstSentAt: new Date() },
      })
    ).count === 1;
  if (isFirstSend) {
    await chargeStarsByAction(organizationId, "forge_proposal_send", { userId, description: "Enviou proposta ao cliente", appSlug: "forge" });
    await applyProposalEvent({
      proposalId: input.id,
      event: "SENT",
      actorId: userId,
      isLinkAlreadySentToLead: params.isLinkAlreadySentToLead,
    });
  }

  if (input.status && previous && previous.status !== input.status) {
    emitProposalStatusWebhook({ proposalId: input.id, fromStatus: previous.status, toStatus: input.status, actorUserId: userId });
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
