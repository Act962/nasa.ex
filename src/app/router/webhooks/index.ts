import { randomBytes } from "node:crypto";
import { z } from "zod";
import { requiredAuthMiddleware } from "@/app/middlewares/auth";
import { base } from "@/app/middlewares/base";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import prisma from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";
import { WEBHOOK_EVENT_TYPES } from "@/features/webhooks/lib/events";
import { buildTestEnvelope } from "@/features/webhooks/server/test-envelope";
import { generateWebhookSecret, webhookDeliveries } from "@/modules/webhooks";
import { validateWebhookUrl } from "@/features/webhooks/server/url";

// App Webhooks (spec 0175). A matriz de Permissões (`webhooks`) é aplicada no router raiz pelo nome de cada
// procedure; aqui toda consulta filtra pela empresa ativa (CA-3).

const orgProcedure = base.use(requiredAuthMiddleware).use(requireOrgMiddleware);

const STATS_WINDOW_DAYS = 7;
const DELIVERIES_PAGE_SIZE = 50;

const eventTypesSchema = z.array(z.enum(WEBHOOK_EVENT_TYPES)).min(1, "Escolha pelo menos um evento");

const endpointSummarySelect = {
  id: true,
  name: true,
  url: true,
  events: true,
  isActive: true,
  disabledReason: true,
  consecutiveFailures: true,
  trackingId: true,
  tracking: { select: { name: true } },
  createdAt: true,
  updatedAt: true,
} as const;

async function findOrgEndpoint(organizationId: string, endpointId: string) {
  return prisma.webhookEndpoint.findFirst({ where: { id: endpointId, organizationId }, select: endpointSummarySelect });
}

async function assertTrackingInOrg(organizationId: string, trackingId: string | null | undefined): Promise<boolean> {
  if (!trackingId) return true;
  const tracking = await prisma.tracking.findFirst({ where: { id: trackingId, organizationId }, select: { id: true } });
  return Boolean(tracking);
}

type DailyStatRow = { endpoint_id: string; day: Date; total: number; failed: number; avg_ms: number | null };

const listEndpoints = orgProcedure.handler(async ({ context }) => {
  const organizationId = context.org.id;
  const since = new Date(Date.now() - STATS_WINDOW_DAYS * 24 * 60 * 60 * 1000);
  const [endpoints, dailyStats] = await Promise.all([
    prisma.webhookEndpoint.findMany({ where: { organizationId }, select: endpointSummarySelect, orderBy: { createdAt: "desc" } }),
    prisma.$queryRaw<DailyStatRow[]>`
      SELECT endpoint_id,
             date_trunc('day', created_at AT TIME ZONE 'America/Sao_Paulo') AS day,
             count(*)::int AS total,
             count(*) FILTER (WHERE status IN ('FAILED', 'RETRYING'))::int AS failed,
             avg(duration_ms)::int AS avg_ms
      FROM webhook_deliveries
      WHERE organization_id = ${organizationId} AND created_at >= ${since}
      GROUP BY 1, 2`,
  ]);

  const dayKeys = Array.from({ length: STATS_WINDOW_DAYS }, (_, index) => {
    const day = new Date(Date.now() - (STATS_WINDOW_DAYS - 1 - index) * 24 * 60 * 60 * 1000);
    return day.toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
  });

  return endpoints.map((endpoint) => {
    const rows = dailyStats.filter((row) => row.endpoint_id === endpoint.id);
    const total = rows.reduce((sum, row) => sum + row.total, 0);
    const failed = rows.reduce((sum, row) => sum + row.failed, 0);
    const weightedMs = rows.reduce((sum, row) => sum + (row.avg_ms ?? 0) * row.total, 0);
    const byDay = new Map(rows.map((row) => [row.day.toISOString().slice(0, 10), row]));
    return {
      ...endpoint,
      trackingName: endpoint.tracking?.name ?? null,
      stats: {
        total,
        failed,
        errorRate: total > 0 ? failed / total : null,
        avgDurationMs: total > 0 ? Math.round(weightedMs / total) : null,
        daily: dayKeys.map((dayKey) => ({ day: dayKey, total: byDay.get(dayKey)?.total ?? 0, failed: byDay.get(dayKey)?.failed ?? 0 })),
      },
    };
  });
});

const getEndpoint = orgProcedure
  .input(z.object({ endpointId: z.string() }))
  .handler(async ({ context, input, errors }) => {
    const endpoint = await findOrgEndpoint(context.org.id, input.endpointId);
    if (!endpoint) throw errors.NOT_FOUND({ message: "Destino não encontrado" });
    const since = new Date(Date.now() - STATS_WINDOW_DAYS * 24 * 60 * 60 * 1000);
    const statusCounts = await prisma.webhookDelivery.groupBy({
      by: ["status"],
      where: { endpointId: endpoint.id, createdAt: { gte: since } },
      _count: { _all: true },
    });
    const total = statusCounts.reduce((sum, row) => sum + row._count._all, 0);
    const failed = statusCounts
      .filter((row) => row.status === "FAILED" || row.status === "RETRYING")
      .reduce((sum, row) => sum + row._count._all, 0);
    return { ...endpoint, trackingName: endpoint.tracking?.name ?? null, stats: { total, failed } };
  });

/** Segredo só para quem pode editar: o nome cai em "Editar" na matriz. */
const revealSecret = orgProcedure
  .input(z.object({ endpointId: z.string() }))
  .handler(async ({ context, input, errors }) => {
    const endpoint = await prisma.webhookEndpoint.findFirst({
      where: { id: input.endpointId, organizationId: context.org.id },
      select: { secret: true },
    });
    if (!endpoint) throw errors.NOT_FOUND({ message: "Destino não encontrado" });
    return { secret: endpoint.secret };
  });

const listTrackingOptions = orgProcedure.handler(async ({ context }) =>
  prisma.tracking.findMany({
    where: { organizationId: context.org.id, isArchived: false },
    select: { id: true, name: true },
    orderBy: { name: "asc" },
  }),
);

const createEndpoint = orgProcedure
  .input(
    z.object({
      name: z.string().trim().min(1, "Dê um nome ao destino").max(80),
      url: z.string().trim().min(1).max(2000),
      events: eventTypesSchema,
      trackingId: z.string().nullable(),
    }),
  )
  .handler(async ({ context, input, errors }) => {
    const validated = await validateWebhookUrl(input.url);
    if ("error" in validated) throw errors.BAD_REQUEST({ message: validated.error });
    if (!(await assertTrackingInOrg(context.org.id, input.trackingId))) throw errors.NOT_FOUND({ message: "Funil não encontrado" });
    return prisma.webhookEndpoint.create({
      data: {
        organizationId: context.org.id,
        name: input.name,
        url: validated.url,
        events: input.events,
        trackingId: input.trackingId,
        secret: generateWebhookSecret(),
        createdById: context.user.id,
      },
      select: { id: true },
    });
  });

const updateEndpoint = orgProcedure
  .input(
    z.object({
      endpointId: z.string(),
      name: z.string().trim().min(1).max(80).optional(),
      url: z.string().trim().min(1).max(2000).optional(),
      events: eventTypesSchema.optional(),
      trackingId: z.string().nullable().optional(),
      isActive: z.boolean().optional(),
    }),
  )
  .handler(async ({ context, input, errors }) => {
    const endpoint = await findOrgEndpoint(context.org.id, input.endpointId);
    if (!endpoint) throw errors.NOT_FOUND({ message: "Destino não encontrado" });
    const data: Prisma.WebhookEndpointUpdateInput = {};
    if (input.name !== undefined) data.name = input.name;
    if (input.events !== undefined) data.events = input.events;
    if (input.url !== undefined) {
      const validated = await validateWebhookUrl(input.url);
      if ("error" in validated) throw errors.BAD_REQUEST({ message: validated.error });
      data.url = validated.url;
    }
    if (input.trackingId !== undefined) {
      if (!(await assertTrackingInOrg(context.org.id, input.trackingId))) throw errors.NOT_FOUND({ message: "Funil não encontrado" });
      data.tracking = input.trackingId ? { connect: { id: input.trackingId } } : { disconnect: true };
    }
    if (input.isActive !== undefined) {
      data.isActive = input.isActive;
      // Religar dá uma chance nova ao destino desligado por falhas (RF-7).
      if (input.isActive) {
        data.disabledReason = null;
        data.consecutiveFailures = 0;
      }
    }
    await prisma.webhookEndpoint.update({ where: { id: endpoint.id }, data });
    return { id: endpoint.id };
  });

const rotateSecret = orgProcedure
  .input(z.object({ endpointId: z.string() }))
  .handler(async ({ context, input, errors }) => {
    const { count } = await prisma.webhookEndpoint.updateMany({
      where: { id: input.endpointId, organizationId: context.org.id },
      data: { secret: generateWebhookSecret() },
    });
    if (count === 0) throw errors.NOT_FOUND({ message: "Destino não encontrado" });
    return { ok: true };
  });

const deleteEndpoint = orgProcedure
  .input(z.object({ endpointId: z.string() }))
  .handler(async ({ context, input, errors }) => {
    const { count } = await prisma.webhookEndpoint.deleteMany({ where: { id: input.endpointId, organizationId: context.org.id } });
    if (count === 0) throw errors.NOT_FOUND({ message: "Destino não encontrado" });
    return { ok: true };
  });

const listDeliveries = orgProcedure
  .input(
    z.object({
      endpointId: z.string(),
      outcome: z.enum(["all", "succeeded", "failed"]).default("all"),
      eventType: z.enum(WEBHOOK_EVENT_TYPES).nullable().default(null),
      search: z.string().trim().max(100).default(""),
      cursor: z.string().nullable().default(null),
    }),
  )
  .handler(async ({ context, input }) => {
    const where: Prisma.WebhookDeliveryWhereInput = { endpointId: input.endpointId, organizationId: context.org.id };
    if (input.outcome === "succeeded") where.status = "SUCCEEDED";
    if (input.outcome === "failed") where.status = { in: ["FAILED", "RETRYING", "PENDING"] };
    if (input.eventType) where.eventType = input.eventType;
    if (input.search) where.OR = [{ id: input.search }, { eventId: input.search }];
    const deliveries = await prisma.webhookDelivery.findMany({
      where,
      select: {
        id: true,
        eventId: true,
        eventType: true,
        status: true,
        attempts: true,
        responseStatus: true,
        durationMs: true,
        nextRetryAt: true,
        createdAt: true,
      },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: DELIVERIES_PAGE_SIZE + 1,
      ...(input.cursor ? { cursor: { id: input.cursor }, skip: 1 } : {}),
    });
    const hasMore = deliveries.length > DELIVERIES_PAGE_SIZE;
    const page = deliveries.slice(0, DELIVERIES_PAGE_SIZE);
    return { deliveries: page, nextCursor: hasMore ? page[page.length - 1]?.id ?? null : null };
  });

const getDelivery = orgProcedure
  .input(z.object({ deliveryId: z.string() }))
  .handler(async ({ context, input, errors }) => {
    const delivery = await prisma.webhookDelivery.findFirst({
      where: { id: input.deliveryId, organizationId: context.org.id },
      select: {
        id: true,
        eventId: true,
        eventType: true,
        payload: true,
        status: true,
        attempts: true,
        responseStatus: true,
        responseBody: true,
        durationMs: true,
        error: true,
        nextRetryAt: true,
        deliveredAt: true,
        createdAt: true,
        endpoint: { select: { url: true } },
      },
    });
    if (!delivery) throw errors.NOT_FOUND({ message: "Entrega não encontrada" });
    return delivery;
  });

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

const resendDelivery = orgProcedure
  .input(z.object({ deliveryId: z.string() }))
  .handler(async ({ context, input, errors }) => {
    const delivery = await prisma.webhookDelivery.findFirst({
      where: { id: input.deliveryId, organizationId: context.org.id },
      select: { id: true },
    });
    if (!delivery) throw errors.NOT_FOUND({ message: "Entrega não encontrada" });
    return attemptManually(delivery.id);
  });

const sendTestEvent = orgProcedure
  .input(z.object({ endpointId: z.string() }))
  .handler(async ({ context, input, errors }) => {
    const endpoint = await findOrgEndpoint(context.org.id, input.endpointId);
    if (!endpoint) throw errors.NOT_FOUND({ message: "Destino não encontrado" });
    const eventId = `evt_test_${randomBytes(9).toString("base64url")}`;
    const envelope = buildTestEnvelope(eventId, { id: context.org.id, name: context.org.name });
    const delivery = await prisma.webhookDelivery.create({
      data: {
        endpointId: endpoint.id,
        organizationId: context.org.id,
        eventId,
        eventType: envelope.type,
        payload: envelope as unknown as Prisma.InputJsonValue,
      },
      select: { id: true },
    });
    return attemptManually(delivery.id);
  });

export const webhooksRouter = {
  listEndpoints,
  getEndpoint,
  revealSecret,
  listTrackingOptions,
  createEndpoint,
  updateEndpoint,
  rotateSecret,
  deleteEndpoint,
  listDeliveries,
  getDelivery,
  resendDelivery,
  sendTestEvent,
};
