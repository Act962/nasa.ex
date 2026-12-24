import prisma from "@/lib/prisma";
import { emitLeadJourneyWebhooks } from "@/modules/webhooks";

export type LeadJourneyEventKind =
  | "form_submit"
  | "message_in"
  | "message_out"
  | "first_response"
  | "appointment_created"
  | "appointment_done"
  | "appointment_no_show"
  | "status_changed"
  | "tag_added"
  | "tag_removed"
  | "lead_assigned"
  | "linnker_scan"
  | "ctwa_referral"
  | "utm_landing"
  | "won"
  | "lost"
  /** Ligação de voz pelo WhatsApp atendida pelo Astro (spec 0087). */
  | "voice_call"
  /** Aceite ou recusa dos termos pedidos por um fluxo (spec 0099). O texto apresentado fica no `metadata`. */
  | "consent_accepted"
  | "consent_refused"
  /** Compra e cadastro vindos da carteira do ERP (spec 0106), com a data real. */
  | "erp_purchase"
  | "erp_customer_since"
  /** Recebeu uma campanha de email (spec 0107). */
  | "email_sent"
  /** Seção de atendimento: uma oportunidade, com o resumo daquele período (spec 0113). */
  | "attendance_section"
  /** Lançamento do Score de atendimento: `{ points, reason, sectionId }` (spec 0113). */
  | "attendance_score"
  | "appointment_cancelled"
  | "appointment_rescheduled"
  /** Conferência interna no horário do agendamento: Sim / Não / Cancelou (spec 0113, RF-18). */
  | "appointment_check"
  /** Chegou, na sala ou em atendimento: `{ appointmentId, step, roomName }` (spec 0192, RF-9). */
  | "appointment_presence"
  /** Desfecho da consulta: retorno, alta ou indicação (spec 0192, RF-9a). */
  | "appointment_outcome"
  /** De onde o lead veio de verdade, gravado uma vez na criação (spec 0114). */
  | "lead_origin"
  /** Acontecimentos da proposta do Forge, com número e título no metadata (spec 0175). */
  | "proposal_sent"
  | "proposal_viewed"
  | "proposal_accepted"
  | "proposal_rejected"
  | "contract_created"
  | "contract_signed"
  | "contract_canceled"
  /** Mensagem ao cliente configurada na proposta que não saiu, com o motivo (spec 0175, RF-6). */
  | "proposal_message_skipped"
  /** Mensagem de item do acompanhamento que não saiu, com o motivo (spec 0193, RF-20). */
  | "journey_message_skipped";

/** Eventos só da equipe: nunca entram na página pública do lead, que mostra o metadata. */
export const TEAM_ONLY_JOURNEY_KINDS: LeadJourneyEventKind[] = [
  "attendance_section",
  "attendance_score",
  "appointment_check",
  "appointment_presence",
  "appointment_outcome",
  "lead_origin",
  "proposal_message_skipped",
  "journey_message_skipped",
];

export interface TrackLeadEventInput {
  leadId: string;
  kind: LeadJourneyEventKind;
  /** userId que fez o evento (atendente, etc). null = sistema/lead. */
  actorId?: string | null;
  metadata?: Record<string, unknown>;
  /** Sobrescreve o timestamp padrão (now). Útil para backfill ou eventos com data conhecida. */
  occurredAt?: Date;
}

/**
 * Cria um evento na timeline do lead. Best-effort: nunca derruba a request principal.
 *
 * Use este helper em todos os hooks de procedure (chat webhook, lead update,
 * appointment update etc) ao invés de Prisma direto, pra centralizar logging.
 */
export async function trackLeadEvent(input: TrackLeadEventInput) {
  try {
    const event = await prisma.leadJourneyEvent.create({
      data: {
        leadId: input.leadId,
        kind: input.kind,
        actorId: input.actorId ?? null,
        metadata: (input.metadata ?? {}) as object,
        occurredAt: input.occurredAt ?? new Date(),
      },
    });
    // Ponto único de disparo do App Webhooks (spec 0176, D-1). Roda solto: não atrasa nem derruba quem chamou.
    emitLeadJourneyWebhooks({ leadId: input.leadId, kind: input.kind, actorId: input.actorId, metadata: input.metadata, occurredAt: input.occurredAt });
    return event;
  } catch (err) {
    // Logamos mas NÃO repropagamos. Falha no tracking não pode quebrar webhook/UX.
    // Contexto vai interpolado na mensagem: como objeto, o logger do Next serializa
    // como `{}` e o erro fica invisível — foi assim que uma violação de FK passou
    // despercebida, com eventos de jornada sumindo em silêncio.
    console.error(
      `[trackLeadEvent] failed lead=${input.leadId} kind=${input.kind}: ${
        err instanceof Error ? err.message : String(err)
      }`,
    );
    return null;
  }
}
