import "server-only";
import prisma from "@/lib/prisma";
import type { WebhookEventType } from "../../domain/event-catalog";
import type { WebhookChange } from "../../domain/webhook-event";

// `data.change` dos eventos de lead: o antes e o depois com nomes, para o destino não ter de consultar de volta.

function readString(metadata: Record<string, unknown>, ...keys: string[]): string | null {
  for (const key of keys) {
    const value = metadata[key];
    if (typeof value === "string" && value) return value;
  }
  return null;
}

const findStatus = (statusId: string | null) =>
  statusId ? prisma.status.findUnique({ where: { id: statusId }, select: { id: true, name: true } }) : null;
const findTracking = (trackingId: string | null) =>
  trackingId ? prisma.tracking.findUnique({ where: { id: trackingId }, select: { id: true, name: true } }) : null;
const findUser = (userId: string | null) =>
  userId ? prisma.user.findUnique({ where: { id: userId }, select: { id: true, name: true, email: true } }) : null;
const findTag = (tagId: string | null) => (tagId ? prisma.tag.findUnique({ where: { id: tagId }, select: { id: true, name: true } }) : null);

export async function buildLeadChange(type: WebhookEventType, metadata: Record<string, unknown>): Promise<WebhookChange | null> {
  switch (type) {
    case "lead.status_changed": {
      const [from, to] = await Promise.all([
        findStatus(readString(metadata, "previousStatusId", "from", "fromStatusId")),
        findStatus(readString(metadata, "newStatusId", "to", "toStatusId")),
      ]);
      return { from, to };
    }
    case "lead.tracking_changed": {
      const [from, to] = await Promise.all([findTracking(readString(metadata, "previousTrackingId")), findTracking(readString(metadata, "newTrackingId"))]);
      return { from, to };
    }
    case "lead.responsible_changed": {
      const [from, to] = await Promise.all([findUser(readString(metadata, "previousResponsibleId", "from")), findUser(readString(metadata, "newResponsibleId", "to"))]);
      return { from, to };
    }
    case "lead.tag_added":
    case "lead.tag_removed":
      return { tag: await findTag(readString(metadata, "tagId")) };
    case "lead.created":
      return { origin: readString(metadata, "origin"), sourceName: readString(metadata, "sourceName") };
    default:
      return null;
  }
}

/** O que diferencia dois eventos do mesmo tipo no mesmo lead (a etapa de destino, a tag). */
export function leadEventDiscriminator(type: WebhookEventType, metadata: Record<string, unknown>): string | null {
  const keysByType: Partial<Record<WebhookEventType, string[]>> = {
    "lead.status_changed": ["newStatusId", "to", "toStatusId"],
    "lead.tracking_changed": ["newTrackingId"],
    "lead.responsible_changed": ["newResponsibleId", "to"],
    "lead.tag_added": ["tagId"],
    "lead.tag_removed": ["tagId"],
  };
  return readString(metadata, ...(keysByType[type] ?? []));
}
