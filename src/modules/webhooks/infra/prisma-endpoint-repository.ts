import "server-only";
import prisma from "@/lib/prisma";
import type { WebhookEndpointRepository } from "../ports";

export class PrismaEndpointRepository implements WebhookEndpointRepository {
  findSubscribers(params: { organizationId: string; type: string; trackingId: string | null }) {
    return prisma.webhookEndpoint.findMany({
      where: {
        organizationId: params.organizationId,
        isActive: true,
        events: { has: params.type },
        // Sem funil no registro (proposta sem cliente, formulário solto), só os destinos da empresa toda.
        OR: params.trackingId ? [{ trackingId: null }, { trackingId: params.trackingId }] : [{ trackingId: null }],
      },
      select: { id: true },
    });
  }

  async resetFailures(endpointId: string): Promise<void> {
    await prisma.webhookEndpoint.updateMany({ where: { id: endpointId, consecutiveFailures: { gt: 0 } }, data: { consecutiveFailures: 0 } });
  }

  async incrementFailures(endpointId: string) {
    const [endpoint] = await prisma.webhookEndpoint.updateManyAndReturn({
      where: { id: endpointId, isActive: true },
      data: { consecutiveFailures: { increment: 1 } },
      select: { consecutiveFailures: true, isActive: true },
    });
    return endpoint ?? null;
  }

  async disable(endpointId: string, reason: string): Promise<void> {
    await prisma.webhookEndpoint.updateMany({ where: { id: endpointId }, data: { isActive: false, disabledReason: reason } });
  }
}
