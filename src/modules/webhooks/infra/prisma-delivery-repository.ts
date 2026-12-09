import "server-only";
import prisma from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";
import type { WebhookEnvelope } from "../domain/webhook-event";
import type { AttemptRecord, WebhookDeliveryRepository } from "../ports";

export class PrismaDeliveryRepository implements WebhookDeliveryRepository {
  createPending(params: { organizationId: string; envelope: WebhookEnvelope; endpointIds: string[] }) {
    return prisma.webhookDelivery.createManyAndReturn({
      data: params.endpointIds.map((endpointId) => ({
        endpointId,
        organizationId: params.organizationId,
        eventId: params.envelope.id,
        eventType: params.envelope.type,
        payload: params.envelope as unknown as Prisma.InputJsonValue,
      })),
      skipDuplicates: true,
      select: { id: true, endpointId: true },
    });
  }

  async findEndpointsWithEvent(params: { eventId: string; endpointIds: string[]; since: Date }): Promise<string[]> {
    const deliveries = await prisma.webhookDelivery.findMany({
      where: { eventId: params.eventId, endpointId: { in: params.endpointIds }, createdAt: { gte: params.since } },
      select: { endpointId: true },
    });
    return deliveries.map((delivery) => delivery.endpointId);
  }

  findForAttempt(deliveryId: string) {
    return prisma.webhookDelivery.findUnique({
      where: { id: deliveryId },
      select: {
        id: true,
        eventType: true,
        payload: true,
        endpoint: { select: { id: true, url: true, secret: true, isActive: true } },
      },
    });
  }

  async isFinished(deliveryId: string): Promise<boolean> {
    const delivery = await prisma.webhookDelivery.findUnique({ where: { id: deliveryId }, select: { status: true } });
    return !delivery || delivery.status === "SUCCEEDED";
  }

  async recordAttempt(deliveryId: string, attempt: AttemptRecord): Promise<void> {
    await prisma.webhookDelivery.updateMany({
      where: { id: deliveryId },
      data: {
        attempts: { increment: 1 },
        responseStatus: attempt.responseStatus,
        responseBody: attempt.responseBody,
        durationMs: attempt.durationMs,
        error: attempt.error,
        ...(attempt.isDelivered ? { status: "SUCCEEDED", deliveredAt: new Date(), nextRetryAt: null } : {}),
      },
    });
  }

  async markRetrying(deliveryId: string, nextRetryAt: Date): Promise<void> {
    await prisma.webhookDelivery.updateMany({ where: { id: deliveryId, status: "PENDING" }, data: { status: "RETRYING", nextRetryAt } });
  }

  async setNextRetry(deliveryId: string, nextRetryAt: Date): Promise<void> {
    await prisma.webhookDelivery.updateMany({ where: { id: deliveryId }, data: { nextRetryAt } });
  }

  async markFailed(deliveryId: string): Promise<boolean> {
    // `updateMany`: o destino pode ter sido apagado (e a entrega com ele) enquanto as tentativas dormiam.
    const { count } = await prisma.webhookDelivery.updateMany({
      where: { id: deliveryId, status: { not: "SUCCEEDED" } },
      data: { status: "FAILED", nextRetryAt: null },
    });
    return count > 0;
  }
}
