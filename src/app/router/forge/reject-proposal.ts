import { base } from "@/app/middlewares/base";
import prisma from "@/lib/prisma";
import { emitWebhookEvent } from "@/modules/webhooks";
import { z } from "zod";
import { ORPCError } from "@orpc/server";
import { logActivity } from "@/features/admin/lib/activity-logger";
import { broadcastAgentWorkflowEvent } from "@/inngest/utils";
import { addLeadNoteRecord } from "@/features/leads/server/lead-commands";
import { applyClosingTag } from "@/features/forge/lib/proposal-closing";

/**
 * Cliente recusa a proposta pelo link público (spec 0159, RF-7). Não muda o status da proposta (D-3): o cliente
 * ainda pode aceitar depois. O funil fica sabendo pela tag, pela nota no lead e pelo evento `proposal-rejected`.
 */
export const rejectPublicProposal = base
  .route({
    method: "POST",
    path: "/forge/proposals/:token/reject",
    summary: "Reject a public proposal",
  })
  .input(
    z.object({
      token: z.string().min(1),
      reason: z.string().trim().max(1000).optional(),
    }),
  )
  .handler(async ({ input }) => {
    const proposal = await prisma.forgeProposal.findUnique({
      where: { publicToken: input.token },
      select: {
        id: true,
        title: true,
        status: true,
        organizationId: true,
        responsible: { select: { id: true, name: true, email: true, image: true } },
        client: { select: { id: true, name: true, trackingId: true } },
        _count: { select: { contracts: true } },
      },
    });

    if (!proposal) {
      throw new ORPCError("NOT_FOUND", { message: "Proposta não encontrada" });
    }
    if (proposal._count.contracts > 0 || proposal.status === "PAGA") {
      throw new ORPCError("BAD_REQUEST", { message: "Proposta já aceita" });
    }
    if (proposal.status === "CANCELADA" || proposal.status === "EXPIRADA") {
      throw new ORPCError("BAD_REQUEST", { message: "Proposta cancelada ou expirada" });
    }

    const reason = input.reason || null;

    await logActivity({
      organizationId: proposal.organizationId,
      userId: proposal.responsible.id,
      userName: proposal.responsible.name,
      userEmail: proposal.responsible.email,
      userImage: null,
      appSlug: "forge",
      subAppSlug: "forge-proposals",
      action: "forge.proposal.rejected",
      actionLabel: `Cliente recusou a proposta "${proposal.title}"`,
      resource: proposal.title,
      resourceId: proposal.id,
      metadata: { reason },
    });

    const emitRejected = () => emitWebhookEvent({ type: "proposal.rejected", subjectId: proposal.id, change: { reason } });
    if (!proposal.client) emitRejected();

    if (proposal.client) {
      const leadId = proposal.client.id;
      // Recusa repetida (página recarregada, clique de novo) não anota nem avisa os fluxos outra vez.
      const rejectionNotePrefix = `Recusou a proposta "${proposal.title}"`;
      const alreadyRejected = await prisma.leadHistory.findFirst({
        where: { leadId, eventType: "NOTE", notes: { startsWith: rejectionNotePrefix } },
        select: { id: true },
      });
      if (alreadyRejected) return { ok: true as const };
      emitRejected();
      try {
        await addLeadNoteRecord({
          actor: proposal.responsible,
          leadId,
          notes: reason
            ? `${rejectionNotePrefix}. Motivo: ${reason}`
            : `${rejectionNotePrefix} sem informar o motivo.`,
        });
      } catch (error) {
        console.error("[forge/reject-proposal] falha ao anotar no lead", error);
      }

      await applyClosingTag({
        organizationId: proposal.organizationId,
        leadId,
        kind: "rejected",
        actor: proposal.responsible,
      });

      await broadcastAgentWorkflowEvent({
        event: "proposal-rejected",
        leadId,
        trackingId: proposal.client.trackingId,
        organizationId: proposal.organizationId,
        extra: { proposalId: proposal.id, reason },
      });
    }

    return { ok: true as const };
  });
