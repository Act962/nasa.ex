/**
 * Pipeline unificado de "mensagem inbound chegou" — usado por:
 *  - Webhook uazapi (WhatsApp normal): `src/app/api/chat/webhook/route.ts`
 *  - In-Chat composer: `src/app/api/in-chat/[slug]/messages/route.ts`
 *  - In-Chat identify (lead novo): `src/app/api/in-chat/[slug]/identify/route.ts`
 *
 * Antes (PR #71), só o webhook do WhatsApp rodava IA, workflows NEW_LEAD,
 * round-robin, trackLeadEvent, alert engine, idle automation, etc. O
 * endpoint público do In-Chat salvava a mensagem mas NÃO disparava nada
 * disso — gap mapeado em Sprint 3.5.
 *
 * Este módulo extrai as etapas comuns num helper que ambos endpoints
 * chamam, garantindo **paridade estrutural** (não copy-paste). Qualquer
 * mudança futura no fluxo pós-inbound entra aqui, e os 3 endpoints ganham
 * automaticamente.
 *
 * Funções:
 *  - `firePostInboundAutomations()` — dispara todas as automações pós-save
 *    da mensagem. Idempotente do ponto de vista do caller (cada parte é
 *    try/catch interno; falha em uma não derruba as outras).
 *  - `createInChatLead()` — cria Lead+Conversation com source IN_CHAT,
 *    aciona round-robin + workflow NEW_LEAD + logActivity. Usado pelo
 *    identify quando phone novo.
 */

import { IS_LEAD_AI_PAUSE_ENABLED } from "@/features/tracking-chat-ai/lib/lead-ai-pause";
import { applyInboundAutoTags, loadAwaitingState, removeAwaitingTagOnReply } from "@/features/org-defaults/lib/auto-tags";
import { isAttendanceManagedChannel } from "@/features/org-defaults/lib/attendance/flag";
import { applyClientMessageAttendance, applyHumanReplyAttendance, reopenFinishedLead, scheduleHumanAbsentCheck } from "@/features/org-defaults/lib/attendance/state";
import { isHumanReplyRecent } from "@/features/org-defaults/lib/attendance/ai-hold";
import { MAX_IN_SERVICE_AI_MINUTES } from "@/features/tracking-chat-ai/lib/capabilities";
import prisma from "@/lib/prisma";
import { pusherServer } from "@/lib/pusher";
import { inngest } from "@/inngest/client";
import { eventBus } from "@/features/alerts/lib/event-bus";
import { trackLeadEvent } from "@/lib/lead-journey/track";
import { logActivity } from "@/features/admin/lib/activity-logger";
import { assignLeadRoundRobin } from "@/http/rodizio/create-lead";
import { LeadSource } from "@/generated/prisma/enums";
import type { WorkflowLeadMessage } from "@/features/tracking-executions/lib/lead-message";
import { findActiveCampaign } from "@/features/star-friends/lib/campaign/campaign";
import { recordLeadOriginFromLead } from "@/features/leads/lib/lead-origin/record-lead-origin";

const FETCH_TIMEOUT_MS = 10_000;

/* ────────────────────────────────────────────────────────────────────────
 * firePostInboundAutomations
 * ─────────────────────────────────────────────────────────────────────── */

export interface FirePostInboundParams {
  trackingId: string;
  organizationId: string;
  /** Se o tracking tem IA global ligada — controla disparo do Inngest. */
  globalAiActive: boolean;
  /** Lead já carregado da DB com os campos abaixo. */
  lead: {
    id: string;
    isActive: boolean;
    firstResponseAt: Date | null;
    lastInboundAt: Date | null;
    conversation: { id: string } | null;
  };
  /** Mensagem recém-criada (Message.id interno). */
  messageId: string;
  /** ID externo da mensagem (Message.messageId — do uazapi ou inchat-uuid). */
  externalMessageId: string;
  /** Se a mensagem é do atendente (fromMe=true) ou do lead (fromMe=false). */
  fromMe: boolean;
  /** Canal de origem — pro logging/IA decidir nome do event. */
  channel: "WHATSAPP" | "IN_CHAT" | "ASTRO_CHAT" | "INSTAGRAM" | "FACEBOOK";
  /**
   * Mensagem do lead que originou este inbound, no shape que os gatilhos de
   * workflow consomem (spec 0008). Só usada quando `fromMe=false`. Ausente em
   * callers que não têm o texto em mãos.
   */
  leadMessage?: WorkflowLeadMessage;
  /** Toque em botão ou item de lista: mensagem completa, não espera o cliente terminar de digitar. */
  isButtonClick?: boolean;
  /** Eco de mensagem que a própria plataforma enviou (IA, fluxo, mensagem fixa): não é fala de atendente. */
  isPlatformEcho?: boolean;
  /** O Fluxo de Atendimento pegou a mensagem: IA, inatividade e gatilhos de conversa ficam de fora (spec 0139, RF-6). */
  isHandledByAttendanceFlow?: boolean;
  /** Um fluxo abriria, mas o consultor está conversando: agenda a checagem que abre o fluxo se ele sumir (spec 0139, CB-19). */
  isHeldByConsultant?: boolean;
  /** Hora da mensagem no provedor; ausente usa a hora do processamento. */
  messageAt?: Date;
  /** Dados serializáveis pro Pusher per-conversation event. */
  messagePayload: Record<string, any>;
  /** Dados serializáveis pro Pusher per-tracking event (lista de conversas). */
  conversationPayload?: Record<string, any>;
}

/**
 * Dispara todas as automações pós-save de uma mensagem inbound:
 *  1. Atualiza timestamps (Conversation.lastMessage + Lead.{updatedAt,
 *     lastInboundAt|lastOutboundAt, firstResponseAt})
 *  2. trackLeadEvent (timeline da jornada)
 *  3. eventBus.publish "chat.message_received" (alert engine)
 *  4. Inngest "chat/ai.whatsapp-message-received" (IA — quando
 *     globalAiActive=true, fromMe=false e a IA ativa no lead ou clique em menu)
 *     [NOTE] Mantemos o nome `whatsapp-message-received` por enquanto pra
 *     retro-compat com o listener existente. Em sprint futura renomear pra
 *     `chat/ai.message-received` (mais genérico) e adicionar canal no data.
 *  5. dispatchIdleActivityIfActive (automação de ociosidade — só fromMe=false)
 *  6. Pusher per-tracking + per-conversation
 *
 * Cada etapa é try/catch interno — falha numa não bloqueia as outras.
 * Comportamento espelha o webhook do WhatsApp (linhas 830-947 do route.ts).
 */
export const WHATSAPP_BUTTON_CLICK_EVENT = "chat/ai.whatsapp-button-clicked";

export async function firePostInboundAutomations(
  params: FirePostInboundParams,
): Promise<void> {
  const now = new Date();
  const shouldSetFirstResponse =
    params.fromMe &&
    !params.lead.firstResponseAt &&
    params.lead.lastInboundAt !== null;

  // Lido antes de atualizar os horários: diz se o cliente já esperava resposta (spec 0042).
  const awaitingState = params.fromMe
    ? null
    : await loadAwaitingState(params.lead.id).catch(() => null);

  // ── 1. Update timestamps ─────────────────────────────────────────────
  // Mensagem do cliente abre a espera (`awaitingSince`) no mesmo comando que grava o horário: é assim que o
  // estado de atendimento custa uma ida ao banco por mensagem (spec 0113, revisão 9.1).
  const isHumanPhoneReply = params.fromMe && !params.isPlatformEcho;
  let inboundWait: { isFirstOfWait: boolean; awaitingSince: Date; lastHumanReplyAt: Date | null } | null = null;
  try {
    if (params.fromMe) {
      await prisma.conversation.update({
        where: { leadId_trackingId: { leadId: params.lead.id, trackingId: params.trackingId } },
        data: {
          lastMessage: { connect: { id: params.messageId } },
          lead: {
            update: {
              updatedAt: now,
              lastOutboundAt: now,
              ...(isHumanPhoneReply ? { lastHumanReplyAt: params.messageAt ?? now, awaitingSince: null } : {}),
              ...(shouldSetFirstResponse ? { firstResponseAt: now } : {}),
            },
          },
        },
      });
    } else {
      await prisma.conversation.update({
        where: { leadId_trackingId: { leadId: params.lead.id, trackingId: params.trackingId } },
        data: { lastMessage: { connect: { id: params.messageId } } },
      });
      // Conversa finalizada sempre começa uma espera nova: a marca da anterior sobrevive ao "Finalizar" e, sem
      // isto, a mensagem contaria como repetida e o lead nunca reabriria (spec 0113, CB-4).
      // Mensagem que o Fluxo de Atendimento responde não abre espera: a próxima fora dele é que começa o atendimento.
      const isAnsweredByFlow = params.isHandledByAttendanceFlow === true;
      // A comparação e as datas saem do próprio banco (em ms): o driver lê `timestamp` sem fuso no fuso da máquina.
      const [leadTimes] = await prisma.$queryRaw<
        { is_first_of_wait: boolean; awaiting_since_ms: number; last_human_reply_ms: number | null }[]
      >`
        UPDATE leads
        SET updated_at = ${now}, last_inbound_at = ${now},
          awaiting_since = CASE
            WHEN ${isAnsweredByFlow} THEN CASE WHEN status_flow = 'FINISHED' THEN NULL ELSE awaiting_since END
            WHEN status_flow = 'FINISHED' THEN ${now}
            ELSE COALESCE(awaiting_since, ${now})
          END
        WHERE id = ${params.lead.id}
        RETURNING
          awaiting_since = ${now} AS is_first_of_wait,
          (EXTRACT(EPOCH FROM awaiting_since) * 1000)::float8 AS awaiting_since_ms,
          (EXTRACT(EPOCH FROM last_human_reply_at) * 1000)::float8 AS last_human_reply_ms
      `;
      if (leadTimes && !isAnsweredByFlow) {
        inboundWait = {
          isFirstOfWait: leadTimes.is_first_of_wait,
          awaitingSince: new Date(leadTimes.awaiting_since_ms),
          lastHumanReplyAt: leadTimes.last_human_reply_ms === null ? null : new Date(leadTimes.last_human_reply_ms),
        };
      }
    }
  } catch (err) {
    console.error("[pipeline] update_timestamps_failed", err);
  }

  // A IA ou o fluxo estão calados porque um atendente falou há pouco: se ele sumir, uma checagem no fim do prazo
  // traz de volta o fluxo (se há um esperando) ou a IA. Para a IA, só a primeira mensagem da espera agenda; fluxo
  // segurado agenda em qualquer mensagem (a primeira pode não ter aberto fluxo nenhum), e o id da checagem, pelo
  // início da espera, descarta as repetidas. Só se a resposta humana pode estar dentro do prazo máximo.
  const isHandledByAttendanceFlow = params.isHandledByAttendanceFlow === true;
  const isHeldByConsultant = params.isHeldByConsultant === true;
  if (
    inboundWait &&
    ((inboundWait.isFirstOfWait && params.globalAiActive) || isHeldByConsultant) &&
    !isHandledByAttendanceFlow &&
    isHumanReplyRecent(inboundWait.lastHumanReplyAt, now, MAX_IN_SERVICE_AI_MINUTES)
  ) {
    await scheduleHumanAbsentCheck({
      organizationId: params.organizationId,
      leadId: params.lead.id,
      trackingId: params.trackingId,
      awaitingSince: inboundWait.awaitingSince,
      lastHumanReplyAt: inboundWait.lastHumanReplyAt,
      messageId: params.messageId,
    }).catch((error: unknown) => console.error("[pipeline] human_absent_schedule_failed", error));
  }

  // ── 1b. Tags automáticas da empresa (spec 0042) e estado de atendimento (spec 0113) ──
  // Roda antes de acionar a IA: com o estado de atendimento, é aqui que se decide se ela responde agora.
  const isAttendanceStateManaged = isAttendanceManagedChannel(params.organizationId, params.channel);
  try {
    const messageAt = params.messageAt ?? now;
    if (params.fromMe) {
      if (isAttendanceStateManaged) {
        // Mensagem enviada à mão pelo atendente no celular. Eco do que a plataforma mandou não conta.
        if (!params.isPlatformEcho) {
          await applyHumanReplyAttendance({ leadId: params.lead.id, userId: null, at: messageAt });
        }
      } else {
        await removeAwaitingTagOnReply({ organizationId: params.organizationId, leadId: params.lead.id });
      }
    } else {
      await applyInboundAutoTags({
        organizationId: params.organizationId,
        leadId: params.lead.id,
        channel: params.channel,
        wasAwaitingReply: awaitingState?.isAwaitingReply ?? false,
        isAttendanceStateManaged,
      });
      if (isAttendanceStateManaged && !isHandledByAttendanceFlow) {
        await applyClientMessageAttendance({
          leadId: params.lead.id,
          messageId: params.messageId,
          messageText: params.leadMessage?.text ?? null,
          at: messageAt,
          isFirstOfWait: inboundWait?.isFirstOfWait,
        });
      } else {
        // Fluxo de Atendimento no comando, ou canal fora do estado de atendimento: só tira de "Finalizado".
        await reopenFinishedLead({ organizationId: params.organizationId, leadId: params.lead.id, isHandledByAttendanceFlow });
      }
    }
  } catch (err) {
    console.error("[pipeline] auto_tags_failed", err);
  }

  // ── 2. trackLeadEvent (timeline) ─────────────────────────────────────
  try {
    if (params.fromMe) {
      await trackLeadEvent({
        leadId: params.lead.id,
        kind: "message_out",
        metadata: {
          channel: params.channel,
          messageId: params.externalMessageId,
        },
      });
      if (shouldSetFirstResponse) {
        await trackLeadEvent({
          leadId: params.lead.id,
          kind: "first_response",
          metadata: { channel: params.channel },
        });
      }
    } else {
      await trackLeadEvent({
        leadId: params.lead.id,
        kind: "message_in",
        metadata: {
          channel: params.channel,
          messageId: params.externalMessageId,
        },
      });
    }
  } catch (err) {
    console.error("[pipeline] track_lead_event_failed", err);
  }

  // ── 3. Alert engine (só inbound) ─────────────────────────────────────
  if (!params.fromMe && params.lead.conversation?.id) {
    try {
      await eventBus.publish("chat.message_received", {
        conversationId: params.lead.conversation.id,
        messageId: params.messageId,
        isInbound: true,
        orgId: params.organizationId,
      });
    } catch (err) {
      console.error("[pipeline] alert_publish_failed", err);
    }

    // "Lead chamando" do ASTRO (spec 0029, RF-3). Evento separado do de cima
    // para não mudar o dedupe das regras que as orgs já configuraram.
    try {
      const leadInfo = await prisma.lead.findUnique({
        where: { id: params.lead.id },
        select: { name: true, responsibleId: true },
      });
      const messageText = params.leadMessage?.text?.trim() ?? "";
      await eventBus.publish("chat.lead_calling", {
        conversationId: params.lead.conversation.id,
        leadId: params.lead.id,
        leadName: leadInfo?.name ?? undefined,
        responsibleId: leadInfo?.responsibleId ?? null,
        // "Lead está fazendo uma pergunta" no balão do ASTRO (spec 0029).
        isQuestion: messageText.includes("?"),
        messagePreview: messageText ? messageText.slice(0, 120) : undefined,
        actionUrl: `/tracking-chat/${params.lead.conversation.id}`,
        orgId: params.organizationId,
      });
    } catch (err) {
      console.error("[pipeline] lead_calling_publish_failed", err);
    }
  }

  // ── 4. Inngest IA (só inbound + IA do funil conectada) ───────────────
  // IA pausada no lead: só o clique em menu e a campanha acionam o agente, porque disparam fluxo (spec 0113,
  // RF-3). Com o estado de atendimento, a pausa acabou de ser decidida no passo 1b: lê de novo.
  const isLeadAiActiveNow = !IS_LEAD_AI_PAUSE_ENABLED
    ? true
    : isAttendanceStateManaged && !params.fromMe
      ? ((await prisma.lead.findUnique({ where: { id: params.lead.id }, select: { isActive: true } }))?.isActive ?? false)
      : params.lead.isActive;
  // Campanha de sorteio ativa também vale com a IA pausada: a foto do cupom é resposta à campanha (RF-3).
  const hasActiveCampaign =
    !params.fromMe && params.globalAiActive && !isLeadAiActiveNow && !params.isButtonClick
      ? Boolean(await findActiveCampaign(params.organizationId, params.trackingId).catch(() => null))
      : false;
  if (
    !params.fromMe &&
    params.globalAiActive &&
    !isHandledByAttendanceFlow &&
    (isLeadAiActiveNow || params.isButtonClick || hasActiveCampaign) &&
    params.lead.conversation?.id
  ) {
    try {
      await inngest.send({
        // Mantém o nome legado pra não quebrar handler existente em
        // src/inngest/functions/chat-ai-respond.ts. Channel no data
        // permite o listener distinguir origem (WhatsApp vs In-Chat).
        name:
          params.isButtonClick && process.env.ATTENDANCE_CLICK_NO_DEBOUNCE === "true"
            ? WHATSAPP_BUTTON_CLICK_EVENT
            : "chat/ai.whatsapp-message-received",
        data: {
          trackingId: params.trackingId,
          leadId: params.lead.id,
          conversationId: params.lead.conversation.id,
          messageId: params.messageId,
          organizationId: params.organizationId,
          channel: params.channel,
        },
      });
    } catch (err) {
      console.error("[pipeline] inngest_send_failed", err);
    }
  }

  // ── 5. Idle automation (só inbound) ──────────────────────────────────
  if (!params.fromMe && !isHandledByAttendanceFlow) {
    try {
      const { dispatchIdleActivityIfActive } = await import(
        "@/features/tracking-settings/lib/idle-automation-gate"
      );
      await dispatchIdleActivityIfActive({
        leadId: params.lead.id,
        trackingId: params.trackingId,
        organizationId: params.organizationId,
      });
    } catch (err) {
      console.error("[pipeline] idle_gate_failed", err);
    }
  }

  // ── 5b. Primeira interação do dia (só inbound) ───────────────────────
  // Usa `params.lead.lastInboundAt` = valor ANTERIOR (snapshot carregado
  // antes do update da etapa 1) pra detectar lead que volta após dias.
  if (!params.fromMe && !isHandledByAttendanceFlow) {
    try {
      const { dispatchFirstInteractionOfDayIfReturning } = await import(
        "@/features/triggers/components/first-interaction-of-day/dispatch"
      );
      await dispatchFirstInteractionOfDayIfReturning({
        leadId: params.lead.id,
        trackingId: params.trackingId,
        previousLastInboundAt: params.lead.lastInboundAt,
        interactionAt: now,
        leadMessage: params.leadMessage,
      });
    } catch (err) {
      console.error("[pipeline] first_interaction_of_day_gate_failed", err);
    }
  }

  // ── 6. Pusher (per-tracking + per-conversation) ──────────────────────
  try {
    if (params.conversationPayload) {
      await pusherServer.trigger(
        params.trackingId,
        "conversation:new",
        params.conversationPayload,
      );
    }
    if (params.lead.conversation?.id) {
      await pusherServer.trigger(
        params.lead.conversation.id,
        "message:new",
        params.messagePayload,
      );
    }
    await pusherServer.trigger(
      params.trackingId,
      "message:new",
      params.messagePayload,
    );
  } catch (err) {
    console.error("[pipeline] pusher_trigger_failed", err);
  }
}

/* ────────────────────────────────────────────────────────────────────────
 * createInChatLead
 * ─────────────────────────────────────────────────────────────────────── */

export interface CreateInChatLeadParams {
  trackingId: string;
  /** Status de destino dentro do tracking (configurado nas Configurações
   *  da Página). Validado contra o tracking; se ausente/inválido, cai no
   *  primeiro status do funil (order asc). */
  statusId?: string;
  /** Telefone normalizado (só dígitos). Unique per tracking. */
  phone: string;
  /** Nome do lead (do form de identify). */
  name: string;
  /** appOrigin pro workflow NEW_LEAD montar URL absoluta. */
  appOrigin?: string;
  /** Origem do lead — default IN_CHAT. Pedido do Catálogo NERP usa NERP_CATALOG. */
  source?: LeadSource;
  /** Rótulo da origem no activity log — default "In-Chat". */
  sourceLabel?: string;
}

export interface CreateInChatLeadResult {
  lead: {
    id: string;
    name: string;
    phone: string | null;
    isActive: boolean;
    firstResponseAt: Date | null;
    lastInboundAt: Date | null;
    conversation: { id: string };
  };
  isNew: true;
}

/**
 * Cria um Lead novo via In-Chat (página pública identify) com paridade
 * de automações ao webhook do WhatsApp:
 *  - LeadSource = IN_CHAT
 *  - statusFlow = "WAITING" + statusId do primeiro status do tracking
 *  - lastInboundAt = now (lead acabou de chegar)
 *  - Conversation criada inline
 *  - assignLeadRoundRobin (atribuição automática a um atendente)
 *  - Workflow NEW_LEAD POST `/api/workflows/lead/new`
 *  - logActivity "lead.arrived" via In-Chat
 *
 * **NÃO** faz fetch do profile picture (webhook do uazapi sim — vem
 * da uazapi). In-Chat lead começa sem avatar; pode subir depois via
 * profile picker no chat composer.
 *
 * **NÃO** captura CTWA (Click-To-WhatsApp Ads — Meta) — In-Chat não tem
 * referral source de ads.
 *
 * Throws se o tracking não tem status configurado (não rola criar lead
 * sem statusId — DB enforce + funil quebra).
 */
export async function createInChatLead(
  params: CreateInChatLeadParams,
): Promise<CreateInChatLeadResult> {
  const tracking = await prisma.tracking.findUnique({
    where: { id: params.trackingId },
    select: { id: true, name: true, organizationId: true },
  });
  if (!tracking) {
    throw new Error("tracking_not_found");
  }

  // Status de destino: se a página configurou um `statusId`, valida que
  // pertence a este tracking e usa. Senão (ausente/inválido), cai no
  // primeiro status do funil (order asc) — comportamento legado.
  let status = params.statusId
    ? await prisma.status.findFirst({
        where: { id: params.statusId, trackingId: params.trackingId },
        select: { id: true },
      })
    : null;
  if (!status) {
    status = await prisma.status.findFirst({
      where: { trackingId: params.trackingId },
      select: { id: true },
      orderBy: { order: "asc" },
    });
  }
  if (!status) {
    throw new Error("status_not_configured");
  }

  // Pega o menor `order` atual nesse status pra inserir o lead no topo
  // da coluna (mesmo padrão do webhook).
  const firstLead = await prisma.lead.findFirst({
    where: { statusId: status.id },
    select: { order: true },
    orderBy: { order: "asc" },
  });

  const remoteJid = `${params.phone}@s.whatsapp.net`;

  const createdLead = await prisma.lead.create({
    data: {
      name: params.name,
      statusId: status.id,
      phone: params.phone,
      trackingId: params.trackingId,
      source: params.source ?? LeadSource.IN_CHAT,
      order: firstLead ? Number(firstLead.order) - 1 : 0,
      statusFlow: "WAITING",
      lastInboundAt: new Date(),
      conversation: {
        create: {
          remoteJid,
          trackingId: params.trackingId,
          isActive: true,
        },
      },
    },
    select: {
      id: true,
      name: true,
      phone: true,
      isActive: true,
      firstResponseAt: true,
      lastInboundAt: true,
      conversation: { select: { id: true } },
    },
  });

  if (!createdLead.conversation) {
    throw new Error("conversation_creation_failed");
  }

  // Origem real do lead (spec 0114): pedido do catálogo ou a página In-Chat.
  await recordLeadOriginFromLead(createdLead.id, {
    origin: params.source === LeadSource.NERP_CATALOG ? "CATALOG" : "IN_CHAT",
    sourceName: params.sourceLabel ?? null,
  });

  // ── logActivity (best-effort) ──────────────────────────────────────
  try {
    await logActivity({
      organizationId: tracking.organizationId,
      userId: "system",
      userName: "Sistema",
      userEmail: "sistema@nasa",
      appSlug: "tracking",
      action: "lead.arrived",
      actionLabel: `Um lead chegou no tracking "${tracking.name}" via ${params.sourceLabel ?? "In-Chat"} (${createdLead.name ?? params.phone})`,
      resource: createdLead.name ?? params.phone,
      resourceId: createdLead.id,
      metadata: {
        phone: params.phone,
        trackingName: tracking.name,
        source: params.source ?? "IN_CHAT",
      },
    });
  } catch (err) {
    console.error("[createInChatLead] log_activity_failed", err);
  }

  // ── Round-robin (best-effort) ──────────────────────────────────────
  try {
    await prisma.$transaction((tx) =>
      assignLeadRoundRobin(tx, createdLead.id),
    );
  } catch (err) {
    console.error("[createInChatLead] round_robin_failed", err);
  }

  // ── Workflow NEW_LEAD (best-effort, timeout) ───────────────────────
  try {
    const baseUrl = params.appOrigin ?? process.env.NEXT_PUBLIC_BASE_URL;
    if (baseUrl) {
      await fetch(
        `${baseUrl}/api/workflows/lead/new?trackingId=${params.trackingId}&leadId=${createdLead.id}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ trackingId: params.trackingId }),
          signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
        },
      );
    }
  } catch (err) {
    console.error("[createInChatLead] workflow_new_lead_failed", err);
  }

  return {
    lead: {
      id: createdLead.id,
      name: createdLead.name,
      phone: createdLead.phone,
      isActive: createdLead.isActive,
      firstResponseAt: createdLead.firstResponseAt,
      lastInboundAt: createdLead.lastInboundAt,
      conversation: { id: createdLead.conversation.id },
    },
    isNew: true,
  };
}
