import "server-only";
import { sendMemberWhatsAppNotice } from "@/features/astro-bot/lib/member-notice-channel";

import prisma from "@/lib/prisma";
import { pusherServer } from "@/lib/pusher";
import { notificationService } from "@/lib/notifications";
import { buildAstroVoice } from "@/features/astro/lib/astro-voice-catalog";
import {
  isSeverity,
  resolveDisplaySurface,
  requiresAckBySeverity,
  type Severity,
  type DisplaySurface,
} from "@/features/alerts/lib/severity";

export const NOTIF_TYPES = {
  NEW_LEAD:                  "NEW_LEAD",
  AI_TOKEN_ALERT:            "AI_TOKEN_ALERT",
  STARS_ALERT:               "STARS_ALERT",
  CARD_EDIT:                 "CARD_EDIT",
  APPOINTMENT_REMINDER:      "APPOINTMENT_REMINDER",
  INSIGHTS_MOVEMENT:         "INSIGHTS_MOVEMENT",
  PLAN_EXPIRY:               "PLAN_EXPIRY",
  ADMIN_MESSAGE:             "ADMIN_MESSAGE",
  CUSTOM:                    "CUSTOM",
  // ── NASA Payment Fase 2 (governança + cobrança) ────────────────────────
  PAYMENT_APPROVAL_PENDING:  "PAYMENT_APPROVAL_PENDING",
  PAYMENT_APPROVAL_APPROVED: "PAYMENT_APPROVAL_APPROVED",
  PAYMENT_APPROVAL_REJECTED: "PAYMENT_APPROVAL_REJECTED",
  WHATSAPP_CALL_BLOCKED:     "WHATSAPP_CALL_BLOCKED",
  PAYMENT_RECEIVED:          "PAYMENT_RECEIVED",
  PAYMENT_OVERDUE_ALERT:     "PAYMENT_OVERDUE_ALERT",
  PAYMENT_DUNNING_SENT:      "PAYMENT_DUNNING_SENT",
  // ── NASA Payment: metas de vendas e reserva de caixa (spec 0011) ───────
  PAYMENT_RESERVE_AT_RISK:   "PAYMENT_RESERVE_AT_RISK",
  PAYMENT_GOAL_REACHED:      "PAYMENT_GOAL_REACHED",
  PAYMENT_GOAL_WEEKLY:       "PAYMENT_GOAL_WEEKLY",
  PAYMENT_EXPENSE_CRITICAL:  "PAYMENT_EXPENSE_CRITICAL",
  // ── trafeGO: lead captado no wizard (spec 0021) ───────────────────────
  TRAFEGO_LEAD_CAPTURED:     "TRAFEGO_LEAD_CAPTURED",
  // ── ASTRO COMMANDER (spec 0028) ───────────────────────────────────────
  ASTRO_APPROVAL_PENDING:    "ASTRO_APPROVAL_PENDING",
  ASTRO_COMMAND_FAILED:      "ASTRO_COMMAND_FAILED",
  // ── Planner v2 (specs 0057 e 0058) ────────────────────────────────────
  PLANNER_APPROVAL_PENDING:  "PLANNER_APPROVAL_PENDING",
  PLANNER_CHANGES_REQUESTED: "PLANNER_CHANGES_REQUESTED",
  PLANNER_POST_APPROVED:     "PLANNER_POST_APPROVED",
  PLANNER_PUBLISH_FAILED:    "PLANNER_PUBLISH_FAILED",
  PLANNER_ACCOUNT_RECONNECT: "PLANNER_ACCOUNT_RECONNECT",
  // ── Estado de atendimento (spec 0113) ─────────────────────────────────
  LEAD_AWAITING_ATTENTION:   "LEAD_AWAITING_ATTENTION",
  NBOX_FILES_RECEIVED:       "NBOX_FILES_RECEIVED",
  // ── FlowAstro: bloco Avisar a equipe (spec 0156) ──────────────────────
  ATTENDANCE_FLOW_NOTICE:    "ATTENDANCE_FLOW_NOTICE",
  // ── Agenda: aviso à equipe quando o cliente mexe no horário (spec 0167) ─
  AGENDA_APPOINTMENT_CHANGE: "AGENDA_APPOINTMENT_CHANGE",
  // ── Agenda: paciente pronta na sala (spec 0192, RF-4) ─────────────────
  AGENDA_PATIENT_READY: "AGENDA_PATIENT_READY",
  FORGE_PROPOSAL_EVENT: "FORGE_PROPOSAL_EVENT",
  WHATSAPP_ACCOUNT_ALERT: "WHATSAPP_ACCOUNT_ALERT",
} as const;

export type NotifType = (typeof NOTIF_TYPES)[keyof typeof NOTIF_TYPES];

export const NOTIF_META: Record<NotifType, { label: string; appKey: string; description: string }> = {
  NEW_LEAD:             { label: "Novo Lead",                   appKey: "tracking",       description: "Quando um novo lead chegar no CRM/Chat" },
  AI_TOKEN_ALERT:       { label: "Alerta de Tokens IA",         appKey: "insights",       description: "Consumo alto de tokens das integrações com IA" },
  STARS_ALERT:          { label: "Alerta de Stars",             appKey: "stars",          description: "Saldo de Stars baixo na empresa" },
  CARD_EDIT:            { label: "Edição de Card/Tarefa",       appKey: "explorer",       description: "Cards/tarefas editados onde você é responsável ou participante" },
  APPOINTMENT_REMINDER: { label: "Lembrete de Agendamento",     appKey: "spacetime",      description: "Agendamentos próximos do vencimento" },
  INSIGHTS_MOVEMENT:    { label: "Movimentação de Insights",    appKey: "insights",       description: "Novos eventos nos dashboards de insights" },
  PLAN_EXPIRY:          { label: "Vencimento de Plano",         appKey: "billing",        description: "Plano da empresa próximo do vencimento" },
  ADMIN_MESSAGE:        { label: "Mensagem do Admin",           appKey: "admin",          description: "Comunicados enviados pelos administradores da plataforma" },
  CUSTOM:               { label: "Notificação Personalizada",   appKey: "custom",         description: "Alertas e lembretes configurados manualmente" },
  // ── NASA Payment Fase 2 ─────────────────────────────────────────────────
  PAYMENT_APPROVAL_PENDING:  { label: "Aprovação de pagamento pendente",  appKey: "financeiro", description: "Há um pagamento aguardando sua aprovação" },
  PAYMENT_APPROVAL_APPROVED: { label: "Pagamento aprovado",                appKey: "financeiro", description: "Seu pedido de pagamento foi aprovado" },
  WHATSAPP_CALL_BLOCKED:     { label: "Ligação bloqueada pela Meta",       appKey: "chat",       description: "A Meta impediu uma ligação do WhatsApp oficial" },
  PAYMENT_APPROVAL_REJECTED: { label: "Pagamento rejeitado",               appKey: "financeiro", description: "Seu pedido de pagamento foi rejeitado" },
  PAYMENT_RECEIVED:          { label: "Recebimento confirmado",            appKey: "financeiro", description: "Uma conta a receber foi paga pelo cliente" },
  PAYMENT_OVERDUE_ALERT:     { label: "Pagamento em atraso",               appKey: "financeiro", description: "Uma conta venceu e segue pendente" },
  PAYMENT_DUNNING_SENT:      { label: "Cobrança automática enviada",       appKey: "financeiro", description: "A régua de cobrança disparou um lembrete pro cliente" },
  // ── NASA Payment: metas e reserva ───────────────────────────────────────
  PAYMENT_RESERVE_AT_RISK:   { label: "Reserva de caixa em risco",          appKey: "financeiro", description: "O mês caminha para fechar abaixo da reserva definida" },
  PAYMENT_GOAL_REACHED:      { label: "Meta de vendas batida",              appKey: "financeiro", description: "A receita recebida no mês atingiu a meta" },
  PAYMENT_GOAL_WEEKLY:       { label: "Resumo semanal do financeiro",       appKey: "financeiro", description: "Toda segunda: meta, despesas a pagar e caixa projetado" },
  PAYMENT_EXPENSE_CRITICAL:  { label: "Despesa derruba a reserva",          appKey: "financeiro", description: "Uma despesa lançada joga o caixa projetado abaixo da reserva" },
  TRAFEGO_LEAD_CAPTURED:     { label: "Lead novo do trafeGO",               appKey: "trafego",    description: "Alguém preencheu o contato no wizard do trafeGO, mesmo sem pagar" },
  // ── ASTRO COMMANDER ─────────────────────────────────────────────────────
  ASTRO_APPROVAL_PENDING:    { label: "ASTRO aguardando aprovação",        appKey: "astro",      description: "Um comando preparou uma ação e espera alguém aprovar" },
  ASTRO_COMMAND_FAILED:      { label: "Comando do ASTRO falhou",           appKey: "astro",      description: "Uma execução automática terminou com erro" },
  // ── Planner v2 ──────────────────────────────────────────────────────────
  PLANNER_APPROVAL_PENDING:  { label: "Conteúdo para aprovar",             appKey: "nasa-planner", description: "Um post do Planner espera sua aprovação" },
  PLANNER_CHANGES_REQUESTED: { label: "Ajustes pedidos no conteúdo",       appKey: "nasa-planner", description: "O revisor pediu ajustes em um post seu" },
  PLANNER_POST_APPROVED:     { label: "Conteúdo aprovado",                 appKey: "nasa-planner", description: "Um post seu foi aprovado" },
  PLANNER_PUBLISH_FAILED:    { label: "Publicação falhou",                 appKey: "nasa-planner", description: "Um post programado não foi publicado" },
  LEAD_AWAITING_ATTENTION:   { label: "Cliente esperando atendimento",     appKey: "tracking",   description: "Um cliente está sem atendimento humano e a IA assumiu a conversa" },
  PLANNER_ACCOUNT_RECONNECT: { label: "Reconectar conta da Meta",          appKey: "nasa-planner", description: "A conexão de uma conta do Instagram/Facebook expirou" },
  NBOX_FILES_RECEIVED:       { label: "Arquivos recebidos no Nbox",        appKey: "nbox",       description: "Um cliente enviou arquivos pelo link de envio de uma pasta" },
  ATTENDANCE_FLOW_NOTICE:    { label: "Aviso de fluxo de atendimento",     appKey: "tracking",   description: "Um fluxo do FlowAstro avisou você sobre um cliente" },
  AGENDA_APPOINTMENT_CHANGE: { label: "Agendamento marcado, remarcado ou cancelado", appKey: "spacetime", description: "Um cliente mexeu num horário de uma agenda em que você é responsável" },
  AGENDA_PATIENT_READY: { label: "Cliente aguardando no local do atendimento", appKey: "spacetime", description: "Alguém de uma agenda em que você é responsável já está no local do atendimento" },
  FORGE_PROPOSAL_EVENT: { label: "Proposta enviada, aberta, aceita, recusada ou assinada", appKey: "forge", description: "O cliente mexeu numa proposta em que você é responsável" },
  WHATSAPP_ACCOUNT_ALERT: { label: "Alerta do WhatsApp oficial", appKey: "tracking", description: "Modelo aprovado ou recusado, limite do número ou problema na conta do WhatsApp oficial" },
};

interface CreateNotificationOptions {
  userId:         string;
  organizationId?: string;
  type:           NotifType;
  title:          string;
  body:           string;
  appKey?:        string;
  actionUrl?:     string;
  metadata?:      Record<string, unknown>;
  /** Camada de alertas: default "info" preserva comportamento legado. */
  severity?:       Severity;
  /** Override do default deduzido da severity. */
  displaySurface?: DisplaySurface;
  /** Default deriva de severity (critical=true). */
  requiresAck?:    boolean;
  /** Quem chama já cuida do WhatsApp (ex.: aviso do atendimento, com limite próprio). */
  skipWhatsApp?:   boolean;
}

/**
 * Creates an in-app notification and optionally sends via WhatsApp
 * if the user has that preference enabled.
 */
export async function createNotification(opts: CreateNotificationOptions) {
  const {
    userId,
    organizationId,
    type,
    title,
    body,
    appKey,
    actionUrl,
    metadata,
    severity: severityRaw,
    displaySurface: displaySurfaceRaw,
    requiresAck: requiresAckRaw,
    skipWhatsApp,
  } = opts;

  const severity: Severity = isSeverity(severityRaw) ? severityRaw : "info";
  const displaySurface: DisplaySurface =
    displaySurfaceRaw ?? resolveDisplaySurface(severity);
  const requiresAck = requiresAckRaw ?? requiresAckBySeverity(severity);

  // Check preference: should we create in-app + maybe WhatsApp?
  let sendWA = false;
  if (organizationId) {
    const pref = await prisma.userNotificationPreference.findUnique({
      where: { userId_organizationId_notifType: { userId, organizationId, notifType: type } },
      select: { inApp: true, whatsApp: true },
    });
    // Default: inApp=true, whatsApp=false
    const inApp = pref?.inApp ?? true;
    sendWA = !skipWhatsApp && (pref?.whatsApp ?? false);

    if (!inApp && !sendWA) return null; // user opted out completely
  }

  const notif = await prisma.adminNotification.create({
    data: {
      targetType: "user",
      targetId: userId,
      organizationId: organizationId ?? null,
      type,
      title,
      body,
      appKey: appKey ?? NOTIF_META[type as NotifType]?.appKey ?? null,
      actionUrl: actionUrl ?? null,
      metadata: metadata ? (metadata as object) : undefined,
      createdBy: "SYSTEM",
      sentWhatsApp: false,
      severity,
      displaySurface,
      requiresAck,
    },
    select: { id: true },
  });

  // Pusher real-time — best-effort. Quando severity > info, isso garante
  // entrega instantânea sem esperar polling de 30s do bell.
  if (severity !== "info") {
    try {
      await pusherServer.trigger(`private-user-${userId}`, "alert:new", {
        notificationId: notif.id,
        severity,
        displaySurface,
        requiresAck,
        title,
        body,
        actionUrl: actionUrl ?? null,
        eventType: type,
        astro: buildAstroVoice({ kind: type, title, body, actionUrl, severity, payload: metadata }),
      });
    } catch (err) {
      console.error("[notification-service] pusher trigger falhou:", err);
    }
  } else {
    // Info também ganha real-time pra atualizar badge do bell sem esperar polling.
    try {
      await pusherServer.trigger(`private-user-${userId}`, "alert:new", {
        notificationId: notif.id,
        severity: "info",
        displaySurface: "bell",
        requiresAck: false,
        title,
        body,
        actionUrl: actionUrl ?? null,
        eventType: type,
        astro: buildAstroVoice({ kind: type, title, body, actionUrl, severity, payload: metadata }),
      });
    } catch {
      /* silencioso pra info */
    }
  }

  // Web Push — alcança quem está com o app fechado, onde o Pusher acima não
  // chega. Best-effort por desenho: o registro no bell já está gravado e não
  // pode ser invalidado por falha de entrega (spec 0022, RNF-1).
  try {
    await notificationService.send({
      userIds: [userId],
      notification: {
        title,
        body,
        url: actionUrl ?? "/",
        // Mesma notificação substitui a anterior em vez de empilhar.
        tag: `${type}:${notif.id}`,
        data: { notificationId: notif.id, eventType: type },
      },
      channels: ["web-push"],
    });
  } catch (err) {
    console.error("[notification-service] web push falhou:", err);
  }

  // WhatsApp delivery
  if (sendWA && organizationId) {
    try {
      // Sem número liberado ou pela API oficial não sai: o registro não pode dizer que saiu.
      const isSent = await sendWhatsAppNotification({ userId, organizationId, title, body });
      if (isSent) {
        await prisma.adminNotification.update({
          where: { id: notif.id },
          data: { sentWhatsApp: true },
        });
      }
    } catch {
      // Non-blocking — WhatsApp failure doesn't fail the notification
    }
  }

  return notif;
}


/** Aviso por WhatsApp ao número liberado do próprio membro no Astro (nunca a um lead). */
async function sendWhatsAppNotification({
  userId,
  organizationId,
  title,
  body,
}: {
  userId: string;
  organizationId: string;
  title: string;
  body: string;
}) {
  // Só o número liberado do próprio membro no Astro, pelo funil habilitado para o Astro: assim a resposta
  // dele cai no Astro e não vira lead, e o aviso nunca vai a cliente (spec 0113, RF-5). Sem número liberado,
  // fica só no sino.
  return sendMemberWhatsAppNotice({ userId, organizationId, text: `*${title}*\n\n${body}\n\n_NASA.ex Platform_` });
}

/**
 * Bulk create notifications for all users in an org using broadcast.
 */
export async function createOrgNotification({
  organizationId,
  type,
  title,
  body,
  appKey,
  actionUrl,
  metadata,
  severity: severityRaw,
  displaySurface: displaySurfaceRaw,
  requiresAck: requiresAckRaw,
}: {
  organizationId: string;
  type:           NotifType;
  title:          string;
  body:           string;
  appKey?:        string;
  actionUrl?:     string;
  metadata?:      Record<string, unknown>;
  severity?:       Severity;
  displaySurface?: DisplaySurface;
  requiresAck?:    boolean;
}) {
  const severity: Severity = isSeverity(severityRaw) ? severityRaw : "info";
  const displaySurface: DisplaySurface =
    displaySurfaceRaw ?? resolveDisplaySurface(severity);
  const requiresAck = requiresAckRaw ?? requiresAckBySeverity(severity);

  // Create BROADCAST notification (one row for all members)
  const notif = await prisma.adminNotification.create({
    data: {
      targetType: "org",
      targetId: organizationId,
      organizationId,
      type,
      title,
      body,
      appKey: appKey ?? NOTIF_META[type as NotifType]?.appKey ?? null,
      actionUrl: actionUrl ?? null,
      metadata: metadata ? (metadata as object) : undefined,
      createdBy: "SYSTEM",
      sentWhatsApp: false,
      severity,
      displaySurface,
      requiresAck,
    },
    select: { id: true },
  });

  // Pusher real-time pra TODOS os membros via canal da org.
  try {
    await pusherServer.trigger(`private-org-${organizationId}`, "alert:new", {
      notificationId: notif.id,
      severity,
      displaySurface,
      requiresAck,
      title,
      body,
      actionUrl: actionUrl ?? null,
      eventType: type,
      organizationId,
      astro: buildAstroVoice({ kind: type, title, body, actionUrl, severity, payload: metadata }),
    });
  } catch (err) {
    console.error("[notification-service] pusher org trigger falhou:", err);
  }

  // For WhatsApp, we still need to check preferences and send individually
  const membersWithWAPref = await prisma.userNotificationPreference.findMany({
    where: {
      organizationId,
      notifType: type,
      whatsApp: true
    },
    select: { userId: true }
  });

  if (membersWithWAPref.length > 0) {
    await Promise.allSettled(
      membersWithWAPref.map(async (m) => {
        try {
          await sendWhatsAppNotification({ userId: m.userId, organizationId, title, body });
        } catch {
          // ignore failures
        }
      })
    );

    await prisma.adminNotification.update({
      where: { id: notif.id },
      data: { sentWhatsApp: true }
    });
  }

  return notif;
}

