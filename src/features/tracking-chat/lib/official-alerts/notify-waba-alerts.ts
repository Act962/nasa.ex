import "server-only";
import prisma from "@/lib/prisma";
import { createNotification } from "@/features/admin/lib/notification-service";
import { resolveOrgAdmins } from "@/features/alerts/lib/audience-resolver";
import type { Severity } from "@/features/alerts/lib/severity";
import type { WabaAlertEvent } from "@/features/tracking-chat/lib/coexistence/split-webhook-changes";

// Avisos da Meta sobre a conta do WhatsApp oficial (modelo aprovado ou recusado, limite do número, alertas da conta,
// bloqueio): viram notificação no sino e no push dos admins da empresa. Sem isso, o dono só descobria abrindo a tela.

type RawObject = Record<string, unknown>;

export type { WabaAlertEvent };

interface WabaAlertNotice {
  title: string;
  body: string;
  severity: Severity;
  dedupeKey: string;
  target: "templates" | "number";
}

const DEDUPE_WINDOW_MS = 7 * 24 * 60 * 60_000;

const TEMPLATE_REJECTION_REASONS: Record<string, string> = {
  ABUSIVE_CONTENT: "conteúdo contra as regras da Meta",
  INCORRECT_CATEGORY: "a categoria não combina com o texto",
  TAG_CONTENT_MISMATCH: "a categoria não combina com o texto",
  INVALID_FORMAT: "formato inválido",
  PROMOTIONAL: "conteúdo promocional fora das regras",
  SCAM: "conteúdo considerado golpe",
};

const LIMIT_LABELS: Record<string, string> = {
  TIER_50: "50",
  TIER_250: "250",
  TIER_2K: "2.000",
  TIER_10K: "10.000",
  TIER_100K: "100.000",
  TIER_UNLIMITED: "ilimitado",
};

const ACCOUNT_ALERT_LABELS: Record<string, string> = {
  INCREASED_CAPABILITIES_ELIGIBILITY_DEFERRED:
    "A Meta adiou o aumento do limite de mensagens. Use o número por mais alguns dias seguindo as regras ou verifique a empresa.",
  INCREASED_CAPABILITIES_ELIGIBILITY_FAILED:
    "A Meta negou o aumento do limite de mensagens por causa do uso passado. Verifique a empresa ou peça o aumento.",
  INCREASED_CAPABILITIES_ELIGIBILITY_NEED_MORE_INFO:
    "A Meta precisa de mais informações para aumentar o limite de mensagens. Confirme a identidade na Central de Segurança.",
  OBA_APPROVED: "O número ganhou o selo de conta comercial oficial.",
  OBA_REJECTED: "O pedido de selo de conta comercial oficial foi negado. Revise o nome de exibição e peça de novo.",
  PROFILE_PICTURE_LOST: "A foto do perfil do número foi apagada. Envie uma nova foto.",
};

const ACCOUNT_UPDATE_LABELS: Record<string, string> = {
  ACCOUNT_VIOLATION: "A conta do WhatsApp violou regras da Meta. Confira o aviso no WhatsApp Manager.",
  ACCOUNT_RESTRICTION: "A conta do WhatsApp foi restringida por violação de regras. O envio pode estar limitado.",
  ACCOUNT_DELETED: "A conta do WhatsApp foi apagada na Meta. O número deixa de funcionar no ÓRBITA.",
};

function readString(source: RawObject, key: string): string | null {
  const value = source[key];
  if (typeof value === "string" && value.length > 0) return value;
  if (typeof value === "number") return String(value);
  return null;
}

function readObject(source: RawObject, key: string): RawObject | null {
  const value = source[key];
  return value && typeof value === "object" && !Array.isArray(value) ? (value as RawObject) : null;
}

function buildTemplateNotice(event: WabaAlertEvent): WabaAlertNotice | null {
  const status = readString(event.value, "event");
  const name = readString(event.value, "message_template_name") ?? "sem nome";
  const templateId = readString(event.value, "message_template_id") ?? name;
  const baseKey = `template:${templateId}:${status}:${event.time ?? ""}`;
  if (status === "APPROVED" || status === "REINSTATED") {
    return { title: "Modelo aprovado", body: `O modelo "${name}" foi aprovado pela Meta e já pode ser usado nas campanhas.`, severity: "info", dedupeKey: baseKey, target: "templates" };
  }
  if (status === "REJECTED") {
    const reason = TEMPLATE_REJECTION_REASONS[readString(event.value, "reason") ?? ""] ?? "motivo não informado";
    const detail = readString(readObject(event.value, "rejection_info") ?? {}, "reason");
    return {
      title: "Modelo recusado",
      body: `A Meta recusou o modelo "${name}": ${reason}.${detail ? ` Detalhe da Meta: ${detail}` : ""} Ajuste o texto e envie de novo.`,
      severity: "warning",
      dedupeKey: baseKey,
      target: "templates",
    };
  }
  if (status === "FLAGGED") {
    return { title: "Modelo com reclamações", body: `O modelo "${name}" recebeu reclamações dos clientes e pode ser desativado. Revise o texto e quem recebe.`, severity: "warning", dedupeKey: baseKey, target: "templates" };
  }
  if (status === "PAUSED" || status === "DISABLED") {
    const verb = status === "PAUSED" ? "pausado" : "desativado";
    return { title: `Modelo ${verb}`, body: `A Meta ${status === "PAUSED" ? "pausou" : "desativou"} o modelo "${name}" por reclamações dos clientes. Campanhas com ele não saem.`, severity: "warning", dedupeKey: baseKey, target: "templates" };
  }
  return null;
}

function buildLimitNotice(event: WabaAlertEvent): WabaAlertNotice | null {
  const limitEvent = readString(event.value, "event");
  const phone = readString(event.value, "display_phone_number");
  // Aumento de vazão (mensagens por segundo) não é o limite diário de conversas: aviso próprio.
  if (limitEvent === "THROUGHPUT_UPGRADE") {
    return {
      title: "WhatsApp oficial envia mais rápido",
      body: `A Meta aumentou a velocidade de envio${phone ? ` do número ${phone}` : ""}. Campanhas grandes saem mais rápido.`,
      severity: "info",
      dedupeKey: `throughput:${event.wabaId}:${phone ?? ""}:${event.time ?? ""}`,
      target: "number",
    };
  }
  // Número ainda em cadastro: o limite inicial não é novidade para o dono.
  if (limitEvent === "ONBOARDING") return null;
  const limit = readString(event.value, "max_daily_conversations_per_business") ?? readString(event.value, "current_limit");
  if (!limit || !LIMIT_LABELS[limit]) return null;
  return {
    title: "Limite do WhatsApp oficial mudou",
    body: `O limite diário de conversas iniciadas pela empresa${phone ? ` (número ${phone})` : ""} agora é ${LIMIT_LABELS[limit]}.`,
    severity: "info",
    dedupeKey: `limit:${event.wabaId}:${limit}:${event.time ?? ""}`,
    target: "number",
  };
}

function buildAccountAlertNotice(event: WabaAlertEvent): WabaAlertNotice | null {
  const alert = readObject(event.value, "alert_info");
  const alertType = alert ? readString(alert, "alert_type") : null;
  if (!alert || !alertType || readString(alert, "alert_status") === "NONE") return null;
  const metaSeverity = readString(alert, "alert_severity");
  const body = ACCOUNT_ALERT_LABELS[alertType] ?? readString(alert, "alert_description");
  if (!body) return null;
  return {
    title: "Alerta da Meta no WhatsApp oficial",
    body,
    severity: metaSeverity === "CRITICAL" ? "critical" : metaSeverity === "WARNING" ? "warning" : "info",
    dedupeKey: `account_alert:${event.wabaId}:${alertType}:${event.time ?? ""}`,
    target: "number",
  };
}

function buildBanNotice(event: WabaAlertEvent): WabaAlertNotice | null {
  const banState = readString(readObject(event.value, "ban_info") ?? {}, "waba_ban_state");
  const dedupeKey = `account_update:${event.wabaId}:DISABLED_UPDATE:${banState}:${event.time ?? ""}`;
  if (banState === "REINSTATE") {
    return { title: "WhatsApp oficial liberado", body: "A Meta desbloqueou a conta do WhatsApp. O número volta a funcionar normalmente.", severity: "info", dedupeKey, target: "number" };
  }
  if (banState === "SCHEDULE_FOR_DISABLE") {
    return { title: "WhatsApp oficial será bloqueado", body: "A Meta agendou o bloqueio da conta do WhatsApp por violação de regras. Confira o aviso no WhatsApp Manager e peça revisão.", severity: "critical", dedupeKey, target: "number" };
  }
  if (banState === "DISABLE") {
    return { title: "WhatsApp oficial bloqueado", body: "A Meta bloqueou a conta do WhatsApp. O número não envia nem recebe mensagens até a revisão.", severity: "critical", dedupeKey, target: "number" };
  }
  return null;
}

function buildAccountUpdateNotice(event: WabaAlertEvent): WabaAlertNotice | null {
  const updateEvent = readString(event.value, "event");
  if (updateEvent === "DISABLED_UPDATE") return buildBanNotice(event);
  const body = updateEvent ? ACCOUNT_UPDATE_LABELS[updateEvent] : null;
  if (!updateEvent || !body) return null;
  return {
    title: "WhatsApp oficial com problema na Meta",
    body,
    severity: "critical",
    dedupeKey: `account_update:${event.wabaId}:${updateEvent}:${event.time ?? ""}`,
    target: "number",
  };
}

export function buildWabaAlertNotice(event: WabaAlertEvent): WabaAlertNotice | null {
  switch (event.field) {
    case "message_template_status_update":
      return buildTemplateNotice(event);
    case "phone_number_quality_update":
      return buildLimitNotice(event);
    case "account_alerts":
      return buildAccountAlertNotice(event);
    case "account_update":
      return buildAccountUpdateNotice(event);
    default:
      return null;
  }
}

/** Nunca lança: o aviso é efeito colateral e não pode fazer a Meta reentregar o webhook. */
export async function notifyWabaAlerts(
  instances: Array<{ trackingId: string; organizationId: string }>,
  events: WabaAlertEvent[],
): Promise<string[]> {
  const outcomes: string[] = [];
  for (const event of events) {
    const notice = buildWabaAlertNotice(event);
    if (!notice) {
      outcomes.push(`ignored:${event.field}`);
      continue;
    }
    try {
      const organizationIds = [...new Set(instances.map((instance) => instance.organizationId))];
      for (const organizationId of organizationIds) {
        const trackingId = instances.find((instance) => instance.organizationId === organizationId)?.trackingId;
        const actionUrl = notice.target === "templates" || !trackingId ? "/flowastro/campanhas" : `/tracking/${trackingId}/settings?tab=instance`;
        // Dedupe por pessoa: se a entrega cair no meio, a reentrega da Meta completa só quem ficou sem o aviso.
        // A checagem não fecha a corrida de duas entregas simultâneas (aviso repetido, raro): risco aceito, uma
        // trava pediria tabela nova.
        for (const userId of await resolveOrgAdmins(organizationId)) {
          const alreadySent = await prisma.adminNotification.findFirst({
            where: {
              type: "WHATSAPP_ACCOUNT_ALERT",
              organizationId,
              targetId: userId,
              createdAt: { gte: new Date(Date.now() - DEDUPE_WINDOW_MS) },
              metadata: { path: ["dedupeKey"], equals: notice.dedupeKey },
            },
            select: { id: true },
          });
          if (alreadySent) continue;
          await createNotification({
            userId,
            organizationId,
            type: "WHATSAPP_ACCOUNT_ALERT",
            title: notice.title,
            body: notice.body,
            actionUrl,
            severity: notice.severity,
            metadata: { dedupeKey: notice.dedupeKey, wabaId: event.wabaId, field: event.field },
          });
        }
      }
      outcomes.push(`notified:${event.field}`);
    } catch (error) {
      console.warn("[webhook:official] waba_alert_notify_failed", {
        field: event.field,
        error: error instanceof Error ? error.message.slice(0, 200) : "erro",
      });
      outcomes.push(`failed:${event.field}`);
    }
  }
  return outcomes;
}
