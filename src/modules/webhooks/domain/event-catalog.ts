/**
 * Catálogo dos eventos que o App Webhooks envia (spec 0176, RF-3). Importável no navegador: zero imports.
 *
 * Evento novo = uma linha aqui + um `emitWebhookEvent` no ponto da funcionalidade. O `subject` diz qual
 * adaptador monta o corpo completo (ver `infra/subjects/`).
 */

export const WEBHOOK_SUBJECTS = ["lead", "appointment", "proposal", "contract", "form_response", "form"] as const;
export type WebhookSubject = (typeof WEBHOOK_SUBJECTS)[number];

interface EventDefinitionShape {
  subject: WebhookSubject;
  module: string;
  label: string;
}

const EVENT_DEFINITIONS = {
  "lead.created": { subject: "lead", module: "Leads (Tracking)", label: "Lead novo entrou no funil" },
  "lead.status_changed": { subject: "lead", module: "Leads (Tracking)", label: "Mudou de etapa" },
  "lead.tracking_changed": { subject: "lead", module: "Leads (Tracking)", label: "Mudou de funil" },
  "lead.responsible_changed": { subject: "lead", module: "Leads (Tracking)", label: "Mudou de responsável" },
  "lead.tag_added": { subject: "lead", module: "Leads (Tracking)", label: "Ganhou uma tag" },
  "lead.tag_removed": { subject: "lead", module: "Leads (Tracking)", label: "Perdeu uma tag" },

  "appointment.created": { subject: "appointment", module: "Agenda", label: "Agendamento criado" },
  "appointment.rescheduled": { subject: "appointment", module: "Agenda", label: "Agendamento remarcado" },
  "appointment.cancelled": { subject: "appointment", module: "Agenda", label: "Agendamento cancelado (pela equipe ou pelo cliente)" },
  "appointment.completed": { subject: "appointment", module: "Agenda", label: "Cliente compareceu (concluído)" },
  "appointment.no_show": { subject: "appointment", module: "Agenda", label: "Cliente não compareceu" },

  "proposal.created": { subject: "proposal", module: "Forge — Propostas", label: "Proposta criada" },
  "proposal.sent": { subject: "proposal", module: "Forge — Propostas", label: "Proposta enviada ao cliente" },
  "proposal.viewed": { subject: "proposal", module: "Forge — Propostas", label: "Cliente abriu a proposta (1ª vez)" },
  "proposal.accepted": { subject: "proposal", module: "Forge — Propostas", label: "Cliente aceitou pelo link" },
  "proposal.rejected": { subject: "proposal", module: "Forge — Propostas", label: "Cliente recusou pelo link" },
  "proposal.approved": { subject: "proposal", module: "Forge — Propostas", label: "Proposta aprovada" },
  "proposal.paid": { subject: "proposal", module: "Forge — Propostas", label: "Proposta paga" },
  "proposal.expired": { subject: "proposal", module: "Forge — Propostas", label: "Proposta expirada" },
  "proposal.cancelled": { subject: "proposal", module: "Forge — Propostas", label: "Proposta cancelada" },

  "contract.created": { subject: "contract", module: "Forge — Contratos", label: "Contrato gerado" },
  "contract.signed": { subject: "contract", module: "Forge — Contratos", label: "Contrato assinado por todos" },
  "contract.ended": { subject: "contract", module: "Forge — Contratos", label: "Contrato encerrado" },
  "contract.cancelled": { subject: "contract", module: "Forge — Contratos", label: "Contrato cancelado" },

  "form.submitted": { subject: "form_response", module: "Formulários", label: "Formulário respondido (com as respostas)" },
  "form.response_updated": { subject: "form_response", module: "Formulários", label: "Resposta editada pela equipe" },
  "form.response_signed": { subject: "form_response", module: "Formulários", label: "Cliente assinou a resposta pelo link" },
  "form.response_cancelled": { subject: "form_response", module: "Formulários", label: "Resposta cancelada (apagada) pela equipe" },
  "form.published": { subject: "form", module: "Formulários", label: "Formulário publicado" },
  "form.unpublished": { subject: "form", module: "Formulários", label: "Formulário despublicado" },
} as const satisfies Record<string, EventDefinitionShape>;

export type WebhookEventType = keyof typeof EVENT_DEFINITIONS;

export const WEBHOOK_EVENT_TYPES = Object.keys(EVENT_DEFINITIONS) as [WebhookEventType, ...WebhookEventType[]];

export interface WebhookEventDefinition extends EventDefinitionShape {
  type: WebhookEventType;
}

export const WEBHOOK_EVENTS: WebhookEventDefinition[] = WEBHOOK_EVENT_TYPES.map((type) => ({ type, ...EVENT_DEFINITIONS[type] }));

export function isWebhookEventType(value: string): value is WebhookEventType {
  return Object.prototype.hasOwnProperty.call(EVENT_DEFINITIONS, value);
}

export function subjectOfEvent(type: WebhookEventType): WebhookSubject {
  return EVENT_DEFINITIONS[type].subject;
}

export function groupWebhookEventsByModule(): { module: string; events: WebhookEventDefinition[] }[] {
  const groups = new Map<string, WebhookEventDefinition[]>();
  for (const definition of WEBHOOK_EVENTS) {
    const list = groups.get(definition.module) ?? [];
    list.push(definition);
    groups.set(definition.module, list);
  }
  return Array.from(groups, ([module, events]) => ({ module, events }));
}

export const WEBHOOK_SIGNATURE_HEADER = "X-Orbita-Signature";
