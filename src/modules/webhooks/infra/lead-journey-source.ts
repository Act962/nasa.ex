import type { WebhookEventType } from "../domain/event-catalog";
import type { WebhookEventInput } from "../domain/webhook-event";
import { buildLeadChange, leadEventDiscriminator } from "./subjects/lead-change";

// Adaptador de entrada da Jornada do lead (spec 0176, D-1): toda entrada de lead e toda mudança de etapa,
// funil, responsável e tag já passam por `trackLeadEvent`. Formulário NÃO sai daqui: sai do envio da resposta,
// que também cobre resposta sem lead (etapa 2).

export interface LeadJourneySignal {
  leadId: string;
  kind: string;
  actorId?: string | null;
  metadata?: Record<string, unknown>;
  occurredAt?: Date;
}

function resolveLeadEventType(kind: string, metadata: Record<string, unknown>): WebhookEventType | null {
  switch (kind) {
    case "lead_origin":
      // Importação em massa dispararia um POST por linha de uma vez (D-8).
      return metadata.origin === "IMPORT" ? null : "lead.created";
    case "status_changed":
      return metadata.eventType === "TRACKING_CHANGE" ? "lead.tracking_changed" : "lead.status_changed";
    case "lead_assigned":
      return "lead.responsible_changed";
    case "tag_added":
      return "lead.tag_added";
    case "tag_removed":
      return "lead.tag_removed";
    default:
      return null;
  }
}

export function toLeadWebhookEvent(signal: LeadJourneySignal): WebhookEventInput | null {
  const metadata = signal.metadata ?? {};
  const type = resolveLeadEventType(signal.kind, metadata);
  if (!type) return null;
  return {
    type,
    subjectId: signal.leadId,
    change: () => buildLeadChange(type, metadata),
    actorUserId: signal.actorId ?? null,
    discriminator: leadEventDiscriminator(type, metadata),
    occurredAt: signal.occurredAt,
  };
}
