import { base } from "@/app/middlewares/base";
import prisma from "@/lib/prisma";
import { emitWebhookEvent } from "@/modules/webhooks";
import { z } from "zod";
import { ORPCError } from "@orpc/server";
import crypto from "crypto";
import { logActivity } from "@/features/admin/lib/activity-logger";
import { broadcastAgentWorkflowEvent } from "@/inngest/utils";
import {
  addMonths,
  applyClosingTag,
  DEFAULT_CONTRACT_MONTHS,
  formatLeadAddress,
  resolveAcceptContractTemplate,
} from "@/features/forge/lib/proposal-closing";

/**
 * Endpoint público pra cliente aceitar uma proposta. Cria automaticamente
 * um `ForgeContract` (status `PENDENTE_ASSINATURA`) com 1 signatário
 * (o cliente) e retorna o token desse signatário pro redirect ao fluxo
 * de assinatura digital existente em `/contrato/[token]`.
 *
 * Sem auth — cliente acessa a proposta pelo `publicToken`.
 *
 * Idempotente: se a proposta já tem contrato associado (aceitação
 * anterior), reusa o existente em vez de criar duplicata.
 */
export const acceptProposalAsContract = base
  .route({
    method: "POST",
    path: "/forge/proposals/:token/accept",
    summary: "Accept a public proposal — creates a ForgeContract for signing",
  })
  .input(
    z.object({
      token: z.string().min(1),
      clientName: z.string().min(1),
      clientEmail: z.email("Email inválido"),
      clientPhone: z.string().optional(),
      clientDocument: z.string().optional(),
    }),
  )
  .handler(async ({ input, errors }) => {
    const proposal = await prisma.forgeProposal.findUnique({
      where: { publicToken: input.token },
      include: {
        organization: { select: { id: true, name: true } },
        responsible: { select: { id: true, name: true, email: true, image: true } },
        client: {
          select: {
            id: true,
            trackingId: true,
            addressStreet: true,
            addressNumber: true,
            addressComplement: true,
            addressNeighborhood: true,
            addressCity: true,
            addressState: true,
            addressZipCode: true,
          },
        },
        products: {
          select: { quantity: true, unitValue: true, discount: true },
        },
        contracts: {
          select: { id: true, signers: true },
          take: 1,
          orderBy: { createdAt: "desc" },
        },
      },
    });

    if (!proposal) {
      throw new ORPCError("NOT_FOUND", { message: "Proposta não encontrada" });
    }
    if (proposal.status === "CANCELADA" || proposal.status === "EXPIRADA") {
      throw new ORPCError("BAD_REQUEST", {
        message: "Proposta cancelada ou expirada não pode ser aceita",
      });
    }
    if (proposal.validUntil && proposal.validUntil < new Date()) {
      throw new ORPCError("BAD_REQUEST", {
        message: "Proposta expirou em " +
          proposal.validUntil.toLocaleDateString("pt-BR"),
      });
    }

    // Idempotência: se já existe contrato associado, devolve o token
    // do primeiro signatário pra reentrada no fluxo.
    if (proposal.contracts.length > 0) {
      const existing = proposal.contracts[0];
      const signers = (existing.signers ?? []) as Array<{
        token: string;
        name?: string;
      }>;
      const signerToken = signers[0]?.token ?? "";
      return {
        contractId: existing.id,
        signerToken,
        reused: true as const,
      };
    }

    // Calcula valor total da proposta (subtotal - desconto top-level)
    const subtotal = proposal.products.reduce((sum, pp) => {
      const base = Number(pp.unitValue) * Number(pp.quantity);
      const disc = Number(pp.discount ?? 0);
      return sum + base - disc;
    }, 0);
    const topDiscount = proposal.discount
      ? proposal.discountType === "PERCENTUAL"
        ? subtotal * (Number(proposal.discount) / 100)
        : Number(proposal.discount)
      : 0;
    const total = Math.max(0, subtotal - topDiscount);

    // Spec 0159: o contrato nasce do modelo (da proposta ou o padrão da empresa); sem modelo, fica a descrição.
    const contractTemplate = await resolveAcceptContractTemplate({
      organizationId: proposal.organizationId,
      proposalTemplateId: proposal.contractTemplateId,
    });

    // Cria o contrato em uma transação atômica.
    const contract = await prisma.$transaction(async (tx) => {
      const last = await tx.forgeContract.findFirst({
        where: { organizationId: proposal.organizationId },
        orderBy: { number: "desc" },
        select: { number: true },
      });
      const number = (last?.number ?? 0) + 1;

      const signerToken = crypto.randomUUID();
      const startDate = new Date();
      const endDate = addMonths(startDate, proposal.contractMonths ?? DEFAULT_CONTRACT_MONTHS);

      const created = await tx.forgeContract.create({
        data: {
          organizationId: proposal.organizationId,
          proposalId: proposal.id,
          number,
          startDate,
          endDate,
          value: total,
          status: "PENDENTE_ASSINATURA",
          templateId: contractTemplate?.id ?? null,
          content: contractTemplate?.content ?? proposal.description ?? null,
          signers: [
            {
              name: input.clientName,
              email: input.clientEmail,
              whatsapp: input.clientPhone ?? null,
              token: signerToken,
              signed_at: null,
            },
          ],
          clientData: {
            name: input.clientName,
            email: input.clientEmail,
            phone: input.clientPhone ?? null,
            document: input.clientDocument ?? null,
            address: proposal.client ? formatLeadAddress(proposal.client) : null,
          },
          // O responsável pela proposta é quem "criou" o contrato no
          // sistema — preserva auditoria.
          createdById: proposal.responsible.id,
        },
        select: { id: true, signers: true },
      });

      // Marca proposta como VISUALIZADA (cliente engajou ativamente)
      if (proposal.status === "ENVIADA" || proposal.status === "RASCUNHO") {
        await tx.forgeProposal.update({
          where: { id: proposal.id },
          data: { status: "VISUALIZADA" },
        });
      }

      return { id: created.id, signers: created.signers };
    });

    // Audit log (best-effort)
    try {
      await logActivity({
        organizationId: proposal.organizationId,
        userId: proposal.responsible.id,
        userName: proposal.responsible.name,
        userEmail: input.clientEmail,
        userImage: null,
        appSlug: "forge",
        subAppSlug: "forge-proposals",
        action: "forge.proposal.accepted",
        actionLabel: `Cliente ${input.clientName} aceitou a proposta "${proposal.title}"`,
        resource: proposal.title,
        resourceId: proposal.id,
        metadata: {
          clientEmail: input.clientEmail,
          clientPhone: input.clientPhone,
          contractId: contract.id,
        },
      });
    } catch (e) {
      console.error("[forge/accept-proposal] logActivity failed", e);
    }

    emitWebhookEvent({
      type: "proposal.accepted",
      subjectId: proposal.id,
      change: { contractId: contract.id, acceptedBy: { name: input.clientName, email: input.clientEmail, phone: input.clientPhone ?? null } },
    });
    emitWebhookEvent({ type: "contract.created", subjectId: contract.id });

    // Emite `proposal-accepted` pro engine de workflows acordar runs que
    // estavam aguardando esse evento via WAIT_FOR_EVENT. Só dispara se a
    // proposta estiver vinculada a um lead (clientId). Best-effort.
    if (proposal.client?.id && proposal.client.trackingId) {
      await broadcastAgentWorkflowEvent({
        event: "proposal-accepted",
        leadId: proposal.client.id,
        trackingId: proposal.client.trackingId,
        organizationId: proposal.organizationId,
        extra: {
          proposalId: proposal.id,
          contractId: contract.id,
          clientName: input.clientName,
        },
      });
    }

    if (proposal.client?.id) {
      await applyClosingTag({
        organizationId: proposal.organizationId,
        leadId: proposal.client.id,
        kind: "accepted",
        actor: proposal.responsible,
      });
    }

    const signers = contract.signers as Array<{ token: string }>;
    return {
      contractId: contract.id,
      signerToken: signers[0]?.token ?? "",
      reused: false as const,
    };
  });
