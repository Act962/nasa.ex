import "server-only";
import prisma from "@/lib/prisma";
import { pusherServer } from "@/lib/pusher";
import { inngest } from "@/inngest/client";
import { Prisma } from "@/generated/prisma/client";
import { sendOfficialCallAction, type OfficialCallRecording } from "@/http/whats-oficial/calls";
import { decryptStoredMetaCredentialsPartial } from "@/features/tracking-chat/lib/providers/meta-credentials";
import { parseAiCapabilities, type AiCapabilities } from "@/features/tracking-chat-ai/lib/capabilities";
import { isCallEnabledForTracking } from "@/features/astro-bot/lib/voice-call/call-config";
import { findOrCreateCallerLead } from "@/features/astro-bot/lib/voice-call/call-record";
import { ensureLeadConversation } from "@/features/tracking-executions/lib/send-template-to-lead";
import { hasAppPermission } from "@/features/permissions/server/app-permission";
import { createNotification, NOTIF_TYPES } from "@/features/admin/lib/notification-service";
import {
  HUMAN_CALL_EVENTS,
  type HumanCallEndedPayload,
  type HumanCallRingingPayload,
  type HumanCallStatus,
  type HumanCallTakenPayload,
} from "../../lib/human-call/human-call-events";
import { describeMetaCallError, formatMetaCallIssue, type MetaCallIssue } from "../../lib/human-call/meta-call-errors";
import { callMessageIdFor, mergeCallMessage, type CallMessageBody } from "./call-message";

// Ligação do WhatsApp oficial atendida pela equipe no Órbita (spec 0202). O estado mora na própria mensagem da ligação.

const ANSWER_PERMISSION_KEY = "chat:atender-ligacao";
const DEFAULT_RECORDING_PURPOSE = "Qualidade do atendimento e registro do que foi combinado";
const ONE_DAY_MS = 24 * 60 * 60 * 1000;

export interface OfficialCallInstance {
  instanceId: string;
  accessToken: string;
  phoneNumberId: string;
  trackingId: string;
  organizationId: string;
}

export interface HumanCallState {
  status: HumanCallStatus;
  metaCallId: string;
  callerPhone: string;
  sdpOffer: string;
  ringUntil: number;
  maxMinutes: number;
  ringedUserIds: string[];
  declinedUserIds: string[];
  answeredByUserId: string | null;
  answeredByName: string | null;
  answeredAt: number | null;
  endedAt: number | null;
  handedToAstro: boolean;
}

export function readHumanCallState(metadata: unknown): HumanCallState | null {
  if (!metadata || typeof metadata !== "object") return null;
  const state = (metadata as { humanCall?: HumanCallState }).humanCall;
  return state && typeof state === "object" && typeof state.metaCallId === "string" ? state : null;
}

export async function loadCallCapabilities(trackingId: string): Promise<AiCapabilities> {
  const settings = await prisma.aiSettings.findUnique({ where: { trackingId }, select: { capabilities: true } });
  return parseAiCapabilities(settings?.capabilities);
}

/** Pedido de gravação para a Meta quando o funil grava as ligações (spec 0202, RF-19). */
export function recordingFor(capabilities: AiCapabilities): OfficialCallRecording | undefined {
  if (!capabilities.voiceCallRecord) return undefined;
  return { purpose: capabilities.voiceCallRecordPurpose || DEFAULT_RECORDING_PURPOSE, announcementLanguage: "pt_BR" };
}

export async function loadOfficialCallInstance(trackingId: string): Promise<OfficialCallInstance | null> {
  const instance = await prisma.whatsAppInstance.findUnique({
    where: { trackingId },
    select: {
      id: true,
      provider: true,
      organizationId: true,
      trackingId: true,
      metaAccessToken: true,
      metaPhoneNumberId: true,
      metaAppSecret: true,
      metaVerifyToken: true,
      metaBusinessAccountId: true,
    },
  });
  if (!instance || instance.provider !== "META_CLOUD") return null;
  const credentials = decryptStoredMetaCredentialsPartial(instance);
  return {
    instanceId: instance.id,
    accessToken: credentials.accessToken,
    phoneNumberId: credentials.phoneNumberId,
    trackingId: instance.trackingId,
    organizationId: instance.organizationId,
  };
}

async function listUsersWhoCanAnswer(trackingId: string, organizationId: string): Promise<string[]> {
  const participants = await prisma.trackingParticipant.findMany({ where: { trackingId }, select: { userId: true } });
  const allowed = await Promise.all(
    participants.map(async (participant) =>
      (await hasAppPermission(organizationId, participant.userId, ANSWER_PERMISSION_KEY, "canCreate")) ? participant.userId : null,
    ),
  );
  return allowed.filter((userId): userId is string => userId !== null);
}

/** Só toca para quem está com o Órbita aberto (RF-3): sem ninguém, nenhum navegador encerraria o toque. */
async function filterUsersOnline(userIds: string[]): Promise<string[]> {
  const presence = await Promise.all(
    userIds.map(async (userId) => {
      try {
        const response = await pusherServer.get({ path: `/channels/private-user-${userId}` });
        const channel = (await response.json()) as { occupied?: boolean };
        return response.ok ? channel.occupied === true : true;
      } catch (presenceError) {
        // Sem resposta do Pusher, toca do mesmo jeito: pior seria recusar uma ligação que alguém atenderia.
        console.warn("[ligacao] não deu para ver quem está com o Órbita aberto:", presenceError instanceof Error ? presenceError.message.slice(0, 120) : "erro");
        return true;
      }
    }),
  );
  return userIds.filter((_userId, index) => presence[index]);
}

async function publishToUsers(userIds: string[], event: string, payload: unknown): Promise<void> {
  await Promise.all(
    userIds.map((userId) =>
      pusherServer.trigger(`private-user-${userId}`, event, payload).catch((publishError: unknown) => {
        console.warn("[ligacao] aviso em tempo real falhou:", publishError instanceof Error ? publishError.message.slice(0, 120) : "erro");
      }),
    ),
  );
}

/** Com `expectedStatus`, a gravação é a disputa: só um caminho tira a ligação daquele estado. */
function writeCallState(messageId: string, state: HumanCallState, options: { body?: CallMessageBody; expectedStatus?: HumanCallStatus } = {}) {
  return mergeCallMessage(messageId, { humanCall: state }, options);
}

async function isCallAlreadySaved(metaCallId: string): Promise<boolean> {
  return (await prisma.message.count({ where: { messageId: callMessageIdFor(metaCallId) } })) > 0;
}

interface IncomingTeamCall {
  instance: OfficialCallInstance;
  metaCallId: string;
  sdpOffer: string;
  callerPhone: string;
  callerName: string | null;
  capabilities: AiCapabilities;
}

/** Grava a ligação na conversa do lead (cria o lead se for número novo). A Meta repete avisos: a segunda gravação não acontece. */
async function saveIncomingCall(params: IncomingTeamCall, status: "ringing" | "missed", ringedUserIds: string[]) {
  const { instance, capabilities } = params;
  const lead = await findOrCreateCallerLead({
    trackingId: instance.trackingId,
    callerPhone: params.callerPhone,
    callerName: params.callerName,
  });
  if (!lead) return "no_lead" as const;
  const conversationId = await ensureLeadConversation(instance.trackingId, { id: lead.id, phone: lead.phone });
  const messageId = callMessageIdFor(params.metaCallId);
  const now = Date.now();
  const ringUntil = status === "ringing" ? now + capabilities.voiceCallRingSeconds * 1000 : now;
  const state: HumanCallState = {
    status,
    metaCallId: params.metaCallId,
    callerPhone: params.callerPhone,
    sdpOffer: params.sdpOffer,
    ringUntil,
    maxMinutes: capabilities.voiceCallMaxMinutes,
    ringedUserIds,
    declinedUserIds: [],
    answeredByUserId: null,
    answeredByName: null,
    answeredAt: null,
    endedAt: status === "missed" ? now : null,
    handedToAstro: false,
  };
  const body = JSON.stringify({ type: "voice", status: status === "missed" ? "missed" : "started", durationSec: null });
  try {
    await prisma.message.create({
      data: {
        conversationId,
        messageId,
        body,
        mediaType: "voice_call",
        fromMe: false,
        status: "SEEN",
        senderName: params.callerName,
        metadata: { humanCall: state } as object,
      },
    });
  } catch (createError) {
    if (createError instanceof Prisma.PrismaClientKnownRequestError && createError.code === "P2002") return "already_saved" as const;
    throw createError;
  }
  return { messageId, conversationId, leadId: lead.id, ringUntil };
}

/** Ninguém para atender: a ligação aparece como perdida na conversa, para a equipe retornar (RF-9, RF-10). */
export async function recordMissedTeamCall(params: IncomingTeamCall): Promise<void> {
  await saveIncomingCall(params, "missed", []);
}

/** Toca a ligação para quem pode atender (RF-3, RF-4). Aviso repetido da Meta devolve "already_handled" e não mexe na ligação. */
export async function ringTeamForCall(params: IncomingTeamCall): Promise<"ringing" | "nobody" | "already_handled"> {
  if (await isCallAlreadySaved(params.metaCallId)) return "already_handled";
  const { instance, capabilities } = params;
  const userIds = await filterUsersOnline(await listUsersWhoCanAnswer(instance.trackingId, instance.organizationId));
  if (userIds.length === 0) return "nobody";
  const saved = await saveIncomingCall(params, "ringing", userIds);
  if (saved === "already_saved") return "already_handled";
  if (saved === "no_lead") return "nobody";
  const { messageId, conversationId, leadId, ringUntil } = saved;
  // Fim do toque garantido pelo servidor, mesmo que todos fechem o Órbita. Sem o Inngest, resta o relógio do navegador.
  await inngest
    .send({ name: "calls/team.ringing", data: { messageId, organizationId: instance.organizationId, ringUntil } })
    .catch((sendError: unknown) => console.warn("[ligacao] fim do toque não agendado:", sendError instanceof Error ? sendError.message.slice(0, 120) : "erro"));
  const [leadRecord, tracking] = await Promise.all([
    prisma.lead.findUnique({ where: { id: leadId }, select: { name: true } }),
    prisma.tracking.findUnique({ where: { id: instance.trackingId }, select: { name: true } }),
  ]);

  const payload: HumanCallRingingPayload = {
    messageId,
    conversationId,
    leadId,
    leadName: leadRecord?.name ?? params.callerName ?? "Cliente",
    callerPhone: params.callerPhone,
    trackingName: tracking?.name ?? "",
    sdpOffer: params.sdpOffer,
    ringUntil,
    maxMinutes: capabilities.voiceCallMaxMinutes,
  };
  await publishToUsers(userIds, HUMAN_CALL_EVENTS.ringing, payload);
  return "ringing";
}

async function loadCallMessage(messageId: string, organizationId: string) {
  const message = await prisma.message.findFirst({
    where: { messageId, conversation: { tracking: { organizationId } } },
    select: { messageId: true, metadata: true, conversation: { select: { trackingId: true } } },
  });
  const state = message ? readHumanCallState(message.metadata) : null;
  return message && state ? { trackingId: message.conversation.trackingId, state } : null;
}

export class HumanCallError extends Error {
  constructor(
    readonly reason: "not_found" | "not_allowed" | "already_taken" | "not_ringing" | "meta_refused",
    message: string,
    readonly issue?: MetaCallIssue,
  ) {
    super(message);
  }
}

/** Só uma pessoa atende (RF-5): quem gravar primeiro o "answering" leva; a outra recebe "já atendeu". */
export async function answerHumanCall(params: {
  organizationId: string;
  messageId: string;
  userId: string;
  userName: string;
  sdpAnswer: string;
}): Promise<{ maxMinutes: number }> {
  const loaded = await loadCallMessage(params.messageId, params.organizationId);
  if (!loaded) throw new HumanCallError("not_found", "Ligação não encontrada.");
  if (!loaded.state.ringedUserIds.includes(params.userId)) {
    throw new HumanCallError("not_allowed", "Esta ligação não tocou para você.");
  }
  const answered: HumanCallState = {
    ...loaded.state,
    status: "answered",
    answeredByUserId: params.userId,
    answeredByName: params.userName,
    answeredAt: Date.now(),
  };
  const isClaimed = await writeCallState(params.messageId, answered, { expectedStatus: "ringing" });
  if (!isClaimed) {
    const current = await loadCallMessage(params.messageId, params.organizationId);
    const byName = current?.state.answeredByName;
    throw new HumanCallError("already_taken", byName ? `${byName} já atendeu esta ligação.` : "Esta ligação não está mais tocando.");
  }

  const instance = await loadOfficialCallInstance(loaded.trackingId);
  if (!instance) throw new HumanCallError("not_found", "Número oficial não encontrado.");
  const recording = recordingFor(await loadCallCapabilities(loaded.trackingId));
  try {
    await sendOfficialCallAction(instance.accessToken, instance.phoneNumberId, {
      callId: loaded.state.metaCallId,
      action: "pre_accept",
      sdpAnswer: params.sdpAnswer,
    });
    await sendOfficialCallAction(instance.accessToken, instance.phoneNumberId, {
      callId: loaded.state.metaCallId,
      action: "accept",
      sdpAnswer: params.sdpAnswer,
      recording,
    });
  } catch (acceptError) {
    const issue = describeMetaCallError(acceptError);
    await writeCallState(params.messageId, { ...answered, status: "failed", endedAt: Date.now() }, { body: { status: "missed", durationSec: null } });
    await recordCallingBlocked(instance, issue);
    await publishToUsers(loaded.state.ringedUserIds, HUMAN_CALL_EVENTS.ended, { messageId: params.messageId, status: "failed" } satisfies HumanCallEndedPayload);
    throw new HumanCallError("meta_refused", formatMetaCallIssue(issue), issue);
  }
  await clearCallingBlocked(instance.instanceId);
  // O cliente pode ter desligado enquanto a Meta conectava: o fim já gravado não volta a "em ligação".
  const isStillAnswered = await writeCallState(params.messageId, answered, { body: { status: "started", durationSec: null }, expectedStatus: "answered" });
  if (!isStillAnswered) throw new HumanCallError("not_ringing", "O cliente desligou antes de a ligação conectar.");
  const taken: HumanCallTakenPayload = { messageId: params.messageId, answeredByUserId: params.userId, answeredByName: params.userName };
  await publishToUsers(loaded.state.ringedUserIds, HUMAN_CALL_EVENTS.taken, taken);
  return { maxMinutes: loaded.state.maxMinutes };
}

/** Recusar tira o toque só de quem recusou; se todos recusarem, a ligação segue como se ninguém atendesse. */
export async function declineHumanCall(params: { organizationId: string; messageId: string; userId: string }) {
  const loaded = await loadCallMessage(params.messageId, params.organizationId);
  if (!loaded || loaded.state.status !== "ringing") return { isEveryoneDeclined: false };
  const declinedUserIds = Array.from(new Set([...loaded.state.declinedUserIds, params.userId]));
  await writeCallState(params.messageId, { ...loaded.state, declinedUserIds }, { expectedStatus: "ringing" });
  return { isEveryoneDeclined: loaded.state.ringedUserIds.every((userId) => declinedUserIds.includes(userId)) };
}

/** Quem atendeu desliga (RF-8): encerra na Meta (fecha a cobrança) e grava a duração. */
export async function hangUpHumanCall(params: { organizationId: string; messageId: string; userId: string }) {
  const loaded = await loadCallMessage(params.messageId, params.organizationId);
  if (!loaded) throw new HumanCallError("not_found", "Ligação não encontrada.");
  if (loaded.state.answeredByUserId !== params.userId) throw new HumanCallError("not_allowed", "Só quem atendeu pode desligar.");
  if (loaded.state.status !== "answered") return;
  const instance = await loadOfficialCallInstance(loaded.trackingId);
  if (instance) {
    await sendOfficialCallAction(instance.accessToken, instance.phoneNumberId, { callId: loaded.state.metaCallId, action: "terminate" }).catch(
      (terminateError: unknown) => console.warn("[ligacao] encerrar na Meta falhou:", describeMetaCallError(terminateError).key),
    );
  }
  await finishCall(params.messageId, loaded.state, "completed");
}

async function finishCall(messageId: string, state: HumanCallState, status: HumanCallStatus) {
  const endedAt = Date.now();
  const durationSec = state.answeredAt ? Math.max(0, Math.round((endedAt - state.answeredAt) / 1000)) : null;
  await writeCallState(messageId, { ...state, status, endedAt }, { body: { status: status === "completed" ? "completed" : "missed", durationSec } });
  await publishToUsers(state.ringedUserIds, HUMAN_CALL_EVENTS.ended, { messageId, status } satisfies HumanCallEndedPayload);
}

/**
 * Ninguém atendeu no tempo do funil (RF-10/11). Chamado pelo navegador que tocava e, por garantia, pelo Inngest.
 * Devolve se a ligação deve ir para o Astro; quem chama faz a passagem, para não criar dependência circular.
 */
export async function giveUpHumanCall(params: { organizationId: string; messageId: string; isForced?: boolean }) {
  const loaded = await loadCallMessage(params.messageId, params.organizationId);
  if (!loaded || loaded.state.status !== "ringing") return { handOffToAstro: null };
  if (!params.isForced && Date.now() < loaded.state.ringUntil) return { handOffToAstro: null };
  const capabilities = await loadCallCapabilities(loaded.trackingId);
  const shouldHandOff = capabilities.voiceCallAnsweredBy === "team_then_astro" && capabilities.voiceCall && isCallEnabledForTracking(loaded.trackingId);
  const isClaimed = await writeCallState(
    params.messageId,
    { ...loaded.state, status: "missed", endedAt: Date.now(), handedToAstro: shouldHandOff },
    { body: { status: shouldHandOff ? "started" : "missed", durationSec: null }, expectedStatus: "ringing" },
  );
  if (!isClaimed) return { handOffToAstro: null };
  await publishToUsers(loaded.state.ringedUserIds, HUMAN_CALL_EVENTS.ended, { messageId: params.messageId, status: "missed" } satisfies HumanCallEndedPayload);
  if (shouldHandOff) {
    return {
      handOffToAstro: {
        trackingId: loaded.trackingId,
        metaCallId: loaded.state.metaCallId,
        sdpOffer: loaded.state.sdpOffer,
        callerPhone: loaded.state.callerPhone,
      },
    };
  }
  const instance = await loadOfficialCallInstance(loaded.trackingId);
  if (instance) {
    await sendOfficialCallAction(instance.accessToken, instance.phoneNumberId, { callId: loaded.state.metaCallId, action: "reject" }).catch(() => undefined);
  }
  return { handOffToAstro: null };
}

/** O Astro recebeu a ligação mas não atendeu (limite, sem crédito, falha): na conversa ela é perdida, não "em andamento". */
export async function markHandedCallAsMissed(metaCallId: string): Promise<void> {
  await mergeCallMessage(callMessageIdFor(metaCallId), {}, { body: { status: "missed", durationSec: null } });
}

/** A Meta avisou que a ligação acabou (cliente desligou). Devolve `true` quando a ligação era da equipe. */
export async function endHumanCallFromMeta(metaCallId: string): Promise<boolean> {
  const messageId = callMessageIdFor(metaCallId);
  const message = await prisma.message.findUnique({ where: { messageId }, select: { metadata: true } });
  const state = message ? readHumanCallState(message.metadata) : null;
  if (!state || state.handedToAstro) return false;
  if (state.status === "ringing") await finishCall(messageId, state, "missed");
  else if (state.status === "answered") await finishCall(messageId, state, "completed");
  return true;
}

/** Só impedimento do número ou da conta marca o número. Cliente que desligou, áudio que falhou e "espere" são daquela ligação. */
const CALL_ONLY_ISSUE_OWNERS: ReadonlySet<MetaCallIssue["owner"]> = new Set(["equipe", "espera"]);

/** Guarda o impedimento no número e avisa o Master e os Moderadores no sino, no máximo uma vez por dia (RF-16). */
export async function recordCallingBlocked(instance: Pick<OfficialCallInstance, "instanceId" | "organizationId">, issue: MetaCallIssue) {
  if (CALL_ONLY_ISSUE_OWNERS.has(issue.owner)) return;
  const current = await prisma.whatsAppInstance.findUnique({
    where: { id: instance.instanceId },
    select: { callingBlockedCode: true, callingBlockedAt: true },
  });
  const isRepeated =
    current?.callingBlockedCode === issue.key && current.callingBlockedAt !== null && Date.now() - current.callingBlockedAt.getTime() < ONE_DAY_MS;
  await prisma.whatsAppInstance.update({
    where: { id: instance.instanceId },
    data: { callingBlockedCode: issue.key, callingBlockedAt: isRepeated ? current?.callingBlockedAt : new Date() },
  });
  if (isRepeated) return;
  const managers = await prisma.member.findMany({
    where: { organizationId: instance.organizationId, role: { in: ["owner", "moderador"] } },
    select: { userId: true },
  });
  await Promise.all(
    managers.map((manager) =>
      createNotification({
        userId: manager.userId,
        organizationId: instance.organizationId,
        type: NOTIF_TYPES.WHATSAPP_CALL_BLOCKED,
        title: "A Meta impediu uma ligação do WhatsApp",
        body: formatMetaCallIssue(issue),
        appKey: "chat",
        actionUrl: "/settings?tab=integrations",
        metadata: { issueKey: issue.key, metaCode: issue.metaCode, fbtraceId: issue.fbtraceId },
        severity: "warning",
      }).catch(() => undefined),
    ),
  );
}

export async function clearCallingBlocked(instanceId: string) {
  await prisma.whatsAppInstance.updateMany({
    where: { id: instanceId, callingBlockedCode: { not: null } },
    data: { callingBlockedCode: null, callingBlockedAt: null },
  });
}
