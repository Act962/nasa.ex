import "server-only";
import { randomBytes } from "node:crypto";
import { ORPCError } from "@orpc/server";
import type { Prisma } from "@/generated/prisma/client";
import prisma from "@/lib/prisma";
import { generateWebhookSecret, webhookDeliveries } from "@/modules/webhooks";
import type { WebhookEventType } from "../lib/events";
import { buildTestEnvelope } from "./test-envelope";
import { validateWebhookUrl } from "./url";

// Comandos de destino do App Webhooks (spec 0176), usados pela tela e pelo MCP do ÓRBITA. Todo comando
// recebe a empresa e só toca destino dela.

async function assertTrackingInOrg(organizationId: string, trackingId: string | null | undefined): Promise<void> {
  if (!trackingId) return;
  const tracking = await prisma.tracking.findFirst({ where: { id: trackingId, organizationId }, select: { id: true } });
  if (!tracking) throw new ORPCError("NOT_FOUND", { message: "Funil não encontrado" });
}

async function toValidUrl(rawUrl: string): Promise<string> {
  const validated = await validateWebhookUrl(rawUrl);
  if ("error" in validated) throw new ORPCError("BAD_REQUEST", { message: validated.error });
  return validated.url;
}

async function assertEndpointInOrg(organizationId: string, endpointId: string): Promise<void> {
  const endpoint = await prisma.webhookEndpoint.findFirst({ where: { id: endpointId, organizationId }, select: { id: true } });
  if (!endpoint) throw new ORPCError("NOT_FOUND", { message: "Destino não encontrado" });
}

export async function createWebhookEndpoint(params: {
  organizationId: string;
  userId: string;
  name: string;
  url: string;
  events: WebhookEventType[];
  trackingId: string | null;
}) {
  const url = await toValidUrl(params.url);
  await assertTrackingInOrg(params.organizationId, params.trackingId);
  return prisma.webhookEndpoint.create({
    data: {
      organizationId: params.organizationId,
      name: params.name,
      url,
      events: params.events,
      trackingId: params.trackingId,
      secret: generateWebhookSecret(),
      createdById: params.userId,
    },
    select: { id: true, secret: true },
  });
}

export async function updateWebhookEndpoint(params: {
  organizationId: string;
  endpointId: string;
  name?: string;
  url?: string;
  events?: WebhookEventType[];
  trackingId?: string | null;
  isActive?: boolean;
}) {
  await assertEndpointInOrg(params.organizationId, params.endpointId);
  const endpointChanges: Prisma.WebhookEndpointUpdateInput = {};
  if (params.name !== undefined) endpointChanges.name = params.name;
  if (params.events !== undefined) endpointChanges.events = params.events;
  if (params.url !== undefined) endpointChanges.url = await toValidUrl(params.url);
  if (params.trackingId !== undefined) {
    await assertTrackingInOrg(params.organizationId, params.trackingId);
    endpointChanges.tracking = params.trackingId ? { connect: { id: params.trackingId } } : { disconnect: true };
  }
  if (params.isActive !== undefined) {
    endpointChanges.isActive = params.isActive;
    // Religar dá uma chance nova ao destino desligado por falhas (RF-7).
    if (params.isActive) {
      endpointChanges.disabledReason = null;
      endpointChanges.consecutiveFailures = 0;
    }
  }
  await prisma.webhookEndpoint.update({ where: { id: params.endpointId }, data: endpointChanges });
  return { id: params.endpointId };
}

async function attemptManually(deliveryId: string) {
  const result = await webhookDeliveries.attempt(deliveryId);
  if (!result.isDelivered) {
    // Falha manual não interrompe as tentativas que o Inngest ainda vai fazer.
    await prisma.webhookDelivery.updateMany({ where: { id: deliveryId, status: { not: "RETRYING" } }, data: { status: "FAILED" } });
  }
  return prisma.webhookDelivery.findUniqueOrThrow({
    where: { id: deliveryId },
    select: { id: true, status: true, responseStatus: true, error: true, durationMs: true },
  });
}

export async function resendWebhookDelivery(params: { organizationId: string; deliveryId: string }) {
  const delivery = await prisma.webhookDelivery.findFirst({
    where: { id: params.deliveryId, organizationId: params.organizationId },
    select: { id: true },
  });
  if (!delivery) throw new ORPCError("NOT_FOUND", { message: "Entrega não encontrada" });
  return attemptManually(delivery.id);
}

export async function sendWebhookTestEvent(params: { organization: { id: string; name: string }; endpointId: string }) {
  await assertEndpointInOrg(params.organization.id, params.endpointId);
  const eventId = `evt_test_${randomBytes(9).toString("base64url")}`;
  const envelope = buildTestEnvelope(eventId, params.organization);
  const delivery = await prisma.webhookDelivery.create({
    data: {
      endpointId: params.endpointId,
      organizationId: params.organization.id,
      eventId,
      eventType: envelope.type,
      payload: envelope as unknown as Prisma.InputJsonValue,
    },
    select: { id: true },
  });
  return attemptManually(delivery.id);
}
