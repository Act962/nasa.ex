import "server-only";
import prisma from "@/lib/prisma";
import { resolveOutboundProvider } from "@/features/tracking-chat/lib/providers/resolve-outbound-provider";
import { normalizePhoneToMetaE164 } from "@/features/tracking-chat/lib/providers/adapters/meta-cloud/normalize-phone";
import { persistOutboundMessage } from "@/features/tracking-chat-ai/lib/persist";
import { chargeMessageOutbound } from "@/features/stars/lib/charge-message-outbound";
import { decryptStoredMetaCredentialsPartial } from "@/features/tracking-chat/lib/providers/meta-credentials";
import { getMessageTemplates } from "@/http/whats-oficial";
import { summarizeTemplate } from "@/app/router/integrations/list-whatsapp-templates";
import { SYSTEM_ACTOR, type LoyaltyActor } from "../actor";
import type { CanonicalInboundStatusUpdate } from "@/features/tracking-chat/lib/providers";
import { auditLoyaltyAction } from "../audit";
import {
  hasEmptyFixedText,
  positionsMissingPrize,
  renderTemplateBody,
  winnerVariableValues,
  type WinnerVariable,
} from "../../utils/winner-notice";

// Aviso dos ganhadores pelo modelo aprovado da Meta (spec 0148). Cada ganhador é reservado antes
// do envio (`notifiedAt`), então dois cliques não mandam duas mensagens; se a Meta recusa, a reserva
// volta e o motivo fica gravado para tentar de novo.

const SEND_BATCH_SIZE = 10;
const ERROR_MAX_LENGTH = 300;

export type NotifyWinnersFailure =
  | "not_found"
  | "no_tracking"
  | "not_official"
  | "no_winners"
  | "missing_prize"
  | "empty_fixed_text"
  | "template_not_found"
  | "template_mismatch";

export type WinnerNoticeResult = { drawId: string; position: number; isSent: boolean; error?: string };

function describeError(error: unknown): string {
  return error instanceof Error ? error.message.slice(0, ERROR_MAX_LENGTH) : "Falha no envio.";
}

/** O modelo vem da Meta, não da tela: o chat registra o texto que o ganhador recebe e a contagem de variáveis confere. */
async function findApprovedTemplate(trackingId: string, templateName: string, languageCode: string) {
  const instance = await prisma.whatsAppInstance.findUnique({
    where: { trackingId },
    select: { metaAccessToken: true, metaPhoneNumberId: true, metaAppSecret: true, metaVerifyToken: true, metaBusinessAccountId: true },
  });
  if (!instance?.metaBusinessAccountId) return null;
  const credentials = decryptStoredMetaCredentialsPartial(instance);
  const response = await getMessageTemplates(credentials.accessToken, instance.metaBusinessAccountId);
  const template = response.data.find((option) => option.status === "APPROVED" && option.name === templateName && option.language === languageCode);
  return template ? summarizeTemplate(template) : null;
}

const UNDELIVERED_NOTICE_ERROR = "A Meta aceitou o envio, mas não entregou. Dá para avisar de novo.";

/** "A Meta não entregou (131042: ...)": o código e o texto vêm do `errorReason` do webhook, quando ele chega. */
function describeUndelivered(errorReason: string | undefined): string {
  if (!errorReason) return UNDELIVERED_NOTICE_ERROR;
  try {
    const parsed = JSON.parse(errorReason) as { code?: number | string; title?: string; message?: string };
    const detail = [parsed.code, parsed.title ?? parsed.message].filter(Boolean).join(": ");
    return detail ? `A Meta não entregou (${detail}). Dá para avisar de novo.`.slice(0, ERROR_MAX_LENGTH) : UNDELIVERED_NOTICE_ERROR;
  } catch {
    return `A Meta não entregou (${errorReason}). Dá para avisar de novo.`.slice(0, ERROR_MAX_LENGTH);
  }
}

/** Volta o ganhador para "não avisado", com o motivo, e registra na auditoria qual wamid falhou. Devolve os wamids que acharam ganhador. */
async function releaseNotices(failures: Array<{ messageId: string; error: string }>): Promise<Set<string>> {
  const matchedMessageIds = new Set<string>();
  if (failures.length === 0) return matchedMessageIds;
  const draws = await prisma.loyaltyCampaignDraw.findMany({
    where: { revokedAt: null, notifiedAt: { not: null }, notifyMessageId: { in: failures.map((failure) => failure.messageId) } },
    select: { id: true, position: true, memberName: true, notifyMessageId: true, campaign: { select: { organizationId: true, name: true } } },
  });
  for (const draw of draws) {
    if (draw.notifyMessageId) matchedMessageIds.add(draw.notifyMessageId);
    const error = failures.find((failure) => failure.messageId === draw.notifyMessageId)?.error ?? UNDELIVERED_NOTICE_ERROR;
    const updated = await prisma.loyaltyCampaignDraw.updateMany({
      where: { id: draw.id, revokedAt: null, notifyMessageId: draw.notifyMessageId },
      data: { notifiedAt: null, notifyMessageId: null, notifyError: error },
    });
    if (updated.count === 0) continue;
    await auditLoyaltyAction({
      organizationId: draw.campaign.organizationId,
      actor: SYSTEM_ACTOR,
      action: "campaign.winner_notice_undelivered",
      actionLabel: `${draw.campaign.name}: aviso do ${draw.position}º ganhador (${draw.memberName}) não foi entregue pela Meta`,
      resourceId: draw.id,
      metadata: { messageId: draw.notifyMessageId, error },
    }).catch((auditError: unknown) => console.error("[star-friends] notice_undelivered_audit_failed", auditError));
  }
  return matchedMessageIds;
}

const UNLINKED_FAILURE_RETRY_MS = 2_000;

/**
 * Webhook oficial: a Meta aceita o modelo e só depois avisa que não entregou (sem forma de pagamento no número,
 * número inválido). Casa pelo wamid gravado no ganhador, sem depender da mensagem do chat.
 */
export async function applyWinnerNoticeStatusUpdates(statusUpdates: ReadonlyArray<CanonicalInboundStatusUpdate> | undefined): Promise<number> {
  const failures = (statusUpdates ?? [])
    .filter((update) => update.status === "failed")
    .map((update) => ({ messageId: update.externalMessageId, error: describeUndelivered(update.errorReason) }));
  const matched = await releaseNotices(failures);
  // A recusa pode chegar antes de o envio gravar o wamid no ganhador (milissegundos depois da resposta da Meta). Uma
  // segunda tentativa curta cobre essa corrida; só roda quando há falha sem dono, o que é raro.
  const unlinked = failures.filter((failure) => !matched.has(failure.messageId));
  if (unlinked.length === 0) return matched.size;
  await new Promise((resolve) => setTimeout(resolve, UNLINKED_FAILURE_RETRY_MS));
  return matched.size + (await releaseNotices(unlinked)).size;
}

/**
 * Avisos enviados antes do tratamento no webhook: a falha só ficou na mensagem do chat (`Message.status`). Roda ao
 * enviar de novo e ao abrir a campanha, para o botão "Avisar ganhadores" reaparecer.
 */
export async function releaseUndeliveredWinnerNotices(campaignId: string): Promise<number> {
  const notifiedDraws = await prisma.loyaltyCampaignDraw.findMany({
    where: { campaignId, revokedAt: null, notifiedAt: { not: null }, notifyMessageId: { not: null } },
    select: { notifyMessageId: true },
  });
  const messageIds = notifiedDraws.map((draw) => draw.notifyMessageId).filter((messageId): messageId is string => Boolean(messageId));
  if (messageIds.length === 0) return 0;
  const failedMessages = await prisma.message.findMany({
    where: { messageId: { in: messageIds }, status: "FAILED" },
    select: { messageId: true },
  });
  return (await releaseNotices(failedMessages.map((message) => ({ messageId: message.messageId, error: UNDELIVERED_NOTICE_ERROR })))).size;
}

export async function notifyCampaignWinners(params: {
  organizationId: string;
  campaignId: string;
  templateName: string;
  languageCode: string;
  variables: WinnerVariable[];
  prizeNames: string[];
  actor: LoyaltyActor;
}) {
  const campaign = await prisma.loyaltyCampaign.findFirst({
    where: { id: params.campaignId, organizationId: params.organizationId },
    select: { id: true, name: true, trackingId: true },
  });
  if (!campaign) return { ok: false as const, reason: "not_found" as NotifyWinnersFailure, missingPositions: [] as number[] };
  if (!campaign.trackingId) return { ok: false as const, reason: "no_tracking" as NotifyWinnersFailure, missingPositions: [] };

  const resolved = await resolveOutboundProvider(campaign.trackingId).catch(() => null);
  if (!resolved || resolved.providerId !== "meta-cloud") return { ok: false as const, reason: "not_official" as NotifyWinnersFailure, missingPositions: [] };
  if (hasEmptyFixedText(params.variables)) return { ok: false as const, reason: "empty_fixed_text" as NotifyWinnersFailure, missingPositions: [] };

  const template = await findApprovedTemplate(campaign.trackingId, params.templateName, params.languageCode).catch(() => null);
  if (!template) return { ok: false as const, reason: "template_not_found" as NotifyWinnersFailure, missingPositions: [] };
  if (!template.flowSendable || template.headerVariableCount > 0 || template.bodyVariableCount !== params.variables.length) {
    return { ok: false as const, reason: "template_mismatch" as NotifyWinnersFailure, missingPositions: [] };
  }

  await releaseUndeliveredWinnerNotices(campaign.id);
  const pendingDraws = await prisma.loyaltyCampaignDraw.findMany({
    where: { campaignId: campaign.id, revokedAt: null, notifiedAt: null },
    orderBy: { position: "asc" },
    select: { id: true, position: true, code: true, memberName: true, memberPhone: true, memberId: true },
  });
  if (pendingDraws.length === 0) return { ok: false as const, reason: "no_winners" as NotifyWinnersFailure, missingPositions: [] };

  const winners = pendingDraws.map((draw) => ({ position: draw.position, code: draw.code, name: draw.memberName }));
  const missingPositions = positionsMissingPrize({ variables: params.variables, winners, prizeNames: params.prizeNames });
  if (missingPositions.length > 0) return { ok: false as const, reason: "missing_prize" as NotifyWinnersFailure, missingPositions };

  // Os nomes vêm da janela do aviso: ali a empresa decide o prêmio de cada posição, depois do sorteio.
  await prisma.loyaltyCampaign.update({ where: { id: campaign.id }, data: { prizeNames: params.prizeNames.map((name) => name.trim()) } });

  const memberIds = pendingDraws.map((draw) => draw.memberId).filter((memberId): memberId is string => Boolean(memberId));
  const members = await prisma.loyaltyMember.findMany({ where: { id: { in: memberIds } }, select: { id: true, lastLeadId: true } });
  const leadIdByMember = new Map(members.map((member) => [member.id, member.lastLeadId]));
  const leadIds = [...new Set([...leadIdByMember.values()].filter((leadId): leadId is string => Boolean(leadId)))];
  const conversations = await prisma.conversation.findMany({
    where: { trackingId: campaign.trackingId, leadId: { in: leadIds } },
    select: { id: true, leadId: true },
  });
  const conversationByLead = new Map(conversations.map((conversation) => [conversation.leadId, conversation.id]));
  const trackingId = campaign.trackingId;
  const campaignName = campaign.name;
  const provider = resolved.provider;
  const templateBody = template.bodyText;
  const templateHeader = template.headerText;
  // Botões fixos (resposta rápida, link e telefone sem variável) não pedem nada no envio; a Meta só exige o índice da resposta rápida.
  const buttonParameters = template.quickReplies.map((button) => ({ index: button.index, subType: "quick_reply" as const, value: button.text }));

  async function notifyOne(draw: (typeof pendingDraws)[number]): Promise<WinnerNoticeResult> {
    // Reserva: só um envio por ganhador, e nunca para um sorteio revogado nesse meio-tempo.
    const claimed = await prisma.loyaltyCampaignDraw.updateMany({
      where: { id: draw.id, revokedAt: null, notifiedAt: null },
      data: { notifiedAt: new Date(), notifyError: null },
    });
    if (claimed.count === 0) return { drawId: draw.id, position: draw.position, isSent: false, error: "Já avisado ou revogado." };

    const values = winnerVariableValues({
      variables: params.variables,
      winner: { position: draw.position, code: draw.code, name: draw.memberName },
      campaignName,
      prizeNames: params.prizeNames,
    });

    // Cobra antes de enviar, como o modelo pelo chat: sem saldo, a mensagem não sai (spec 0148, RF-5).
    try {
      await chargeMessageOutbound({ organizationId: params.organizationId, userId: params.actor.userId ?? undefined, channel: "whatsapp", trackingId, mediaType: "text" });
    } catch (error) {
      const message = describeError(error);
      await prisma.loyaltyCampaignDraw.update({ where: { id: draw.id }, data: { notifiedAt: null, notifyError: message } });
      return { drawId: draw.id, position: draw.position, isSent: false, error: message };
    }

    let externalMessageId: string;
    try {
      const response = await provider.sendTemplate({
        kind: "template",
        to: normalizePhoneToMetaE164(draw.memberPhone),
        templateName: params.templateName,
        languageCode: params.languageCode,
        bodyParameters: values,
        buttonParameters: buttonParameters.length > 0 ? buttonParameters : undefined,
      });
      externalMessageId = response.externalMessageId;
    } catch (error) {
      const message = describeError(error);
      await prisma.loyaltyCampaignDraw.update({ where: { id: draw.id }, data: { notifiedAt: null, notifyError: message } });
      return { drawId: draw.id, position: draw.position, isSent: false, error: message };
    }

    // Daqui em diante a mensagem já saiu: falha só vai para o log, e o ganhador continua avisado.
    await prisma.loyaltyCampaignDraw
      .update({ where: { id: draw.id }, data: { notifyMessageId: externalMessageId } })
      .catch((error: unknown) => console.error("[star-friends] notify_message_id_failed", error));
    const leadId = draw.memberId ? leadIdByMember.get(draw.memberId) : null;
    const conversationId = leadId ? conversationByLead.get(leadId) : undefined;
    if (leadId && conversationId) {
      const body = renderTemplateBody(templateBody, values);
      await persistOutboundMessage({
        conversationId,
        leadId,
        trackingId,
        body: templateHeader ? `*${templateHeader}*\n\n${body}` : body,
        senderName: params.actor.name,
        externalMessageId,
      }).catch((error: unknown) => console.error("[star-friends] notify_persist_failed", error));
    }
    return { drawId: draw.id, position: draw.position, isSent: true };
  }

  const results: WinnerNoticeResult[] = [];
  for (let index = 0; index < pendingDraws.length; index += SEND_BATCH_SIZE) {
    results.push(...(await Promise.all(pendingDraws.slice(index, index + SEND_BATCH_SIZE).map(notifyOne))));
  }

  const sentCount = results.filter((result) => result.isSent).length;
  await auditLoyaltyAction({
    organizationId: params.organizationId,
    actor: params.actor,
    action: "campaign.winners_notified",
    actionLabel: `${campaign.name}: ${sentCount} de ${results.length} ganhador(es) avisado(s) pelo modelo "${params.templateName}"`,
    resourceId: campaign.id,
  });
  return { ok: true as const, sentCount, results };
}
