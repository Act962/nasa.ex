import { z } from "zod";
import { base } from "@/app/middlewares/base";
import { requiredAuthMiddleware } from "@/app/middlewares/auth";
import prisma from "@/lib/prisma";
import { enableOfficialCalling, getOfficialCallingStatus } from "@/http/whats-oficial/calls";
import { createDownloadUrl } from "@/features/nbox/server/storage-objects";
import { isFullAccessRole } from "@/features/permissions/lib/app-permission-catalog";
import { PERMISSION_DENIED_MESSAGE } from "@/features/permissions/lib/permission-denied";
import { describeMetaCallError, formatMetaCallIssue } from "@/features/tracking-chat/lib/human-call/meta-call-errors";
import { finishUnansweredTeamCall } from "@/features/astro-bot/lib/voice-call/call-webhook";
import {
  HumanCallError,
  answerHumanCall,
  clearCallingBlocked,
  declineHumanCall,
  hangUpHumanCall,
  loadOfficialCallInstance,
  readHumanCallState,
  recordCallingBlocked,
} from "@/features/tracking-chat/server/human-call/human-call-service";

// Ligação do WhatsApp oficial atendida pela equipe no Chat (spec 0202).

const RECORDING_URL_TTL_SECONDS = 15 * 60;
/** A Meta não entrega ligação pela API em número de Coexistência: ela toca só no app do celular. */
const COEXISTENCE_CALLS_MESSAGE =
  "Este número também está no aplicativo WhatsApp Business do celular (Coexistência). A Meta não entrega ligações pela API nesse caso: elas tocam só no celular.";
const messageInput = z.object({ messageId: z.string().min(1).max(200) });

/** Empresa da ligação, conferindo que a pessoa é membro dela (a ligação pode ser de um funil fora da empresa ativa). */
async function resolveCallOrganization(messageId: string, userId: string): Promise<string | null> {
  const message = await prisma.message.findUnique({
    where: { messageId },
    select: { conversation: { select: { tracking: { select: { organizationId: true } } } } },
  });
  const organizationId = message?.conversation.tracking.organizationId;
  if (!organizationId) return null;
  const membership = await prisma.member.findFirst({ where: { organizationId, userId }, select: { id: true } });
  return membership ? organizationId : null;
}

function toRouteError(error: unknown, errors: { BAD_REQUEST: (opts: { message: string }) => Error; NOT_FOUND: (opts: { message: string }) => Error; FORBIDDEN: (opts: { message: string }) => Error }) {
  if (!(error instanceof HumanCallError)) return error;
  if (error.reason === "not_found") return errors.NOT_FOUND({ message: error.message });
  if (error.reason === "not_allowed") return errors.FORBIDDEN({ message: error.message });
  return errors.BAD_REQUEST({ message: error.message });
}

async function requireManagerOfTracking(trackingId: string, userId: string) {
  const tracking = await prisma.tracking.findUnique({ where: { id: trackingId }, select: { organizationId: true } });
  if (!tracking) return null;
  const membership = await prisma.member.findFirst({ where: { organizationId: tracking.organizationId, userId }, select: { role: true } });
  return membership && isFullAccessRole(membership.role) ? tracking.organizationId : null;
}

const answer = base
  .use(requiredAuthMiddleware)
  .input(messageInput.extend({ sdpAnswer: z.string().min(20).max(20000) }))
  .handler(async ({ input, context, errors }) => {
    const organizationId = await resolveCallOrganization(input.messageId, context.user.id);
    if (!organizationId) throw errors.NOT_FOUND({ message: "Ligação não encontrada." });
    try {
      return await answerHumanCall({
        organizationId,
        messageId: input.messageId,
        userId: context.user.id,
        userName: context.user.name,
        sdpAnswer: input.sdpAnswer,
      });
    } catch (answerError) {
      throw toRouteError(answerError, errors);
    }
  });

const decline = base
  .use(requiredAuthMiddleware)
  .input(messageInput)
  .handler(async ({ input, context, errors }) => {
    const organizationId = await resolveCallOrganization(input.messageId, context.user.id);
    if (!organizationId) throw errors.NOT_FOUND({ message: "Ligação não encontrada." });
    const { isEveryoneDeclined } = await declineHumanCall({ organizationId, messageId: input.messageId, userId: context.user.id });
    if (isEveryoneDeclined) await finishUnansweredTeamCall({ organizationId, messageId: input.messageId, isForced: true });
    return { ok: true };
  });

const giveUp = base
  .use(requiredAuthMiddleware)
  .input(messageInput)
  .handler(async ({ input, context, errors }) => {
    const organizationId = await resolveCallOrganization(input.messageId, context.user.id);
    if (!organizationId) throw errors.NOT_FOUND({ message: "Ligação não encontrada." });
    const { handedToAstro } = await finishUnansweredTeamCall({ organizationId, messageId: input.messageId });
    return { ok: true, handedToAstro };
  });

const hangUp = base
  .use(requiredAuthMiddleware)
  .input(messageInput)
  .handler(async ({ input, context, errors }) => {
    const organizationId = await resolveCallOrganization(input.messageId, context.user.id);
    if (!organizationId) throw errors.NOT_FOUND({ message: "Ligação não encontrada." });
    try {
      await hangUpHumanCall({ organizationId, messageId: input.messageId, userId: context.user.id });
    } catch (hangUpError) {
      throw toRouteError(hangUpError, errors);
    }
    return { ok: true };
  });

/** Tocador da gravação no Chat (RF-22): quem vê a conversa ouve, por link assinado e curto. */
const recordingUrl = base
  .use(requiredAuthMiddleware)
  .input(messageInput)
  .handler(async ({ input, context, errors }) => {
    const message = await prisma.message.findUnique({
      where: { messageId: input.messageId },
      select: { metadata: true, conversation: { select: { trackingId: true, tracking: { select: { organizationId: true } } } } },
    });
    if (!message) throw errors.NOT_FOUND({ message: "Ligação não encontrada." });
    const isParticipant = await prisma.trackingParticipant.findFirst({
      where: { trackingId: message.conversation.trackingId, userId: context.user.id },
      select: { id: true },
    });
    const membership = await prisma.member.findFirst({
      where: { organizationId: message.conversation.tracking.organizationId, userId: context.user.id },
      select: { role: true },
    });
    if (!isParticipant && !(membership && isFullAccessRole(membership.role))) throw errors.FORBIDDEN({ message: PERMISSION_DENIED_MESSAGE });
    const recording = (message.metadata as { recording?: { nboxItemId?: string } } | null)?.recording;
    if (!recording?.nboxItemId) return { url: null, isAvailable: false };
    const item = await prisma.nBoxItem.findFirst({
      where: { id: recording.nboxItemId, organizationId: message.conversation.tracking.organizationId },
      select: { url: true, name: true },
    });
    if (!item?.url) return { url: null, isAvailable: false };
    return { url: await createDownloadUrl(item.url, item.name, RECORDING_URL_TTL_SECONDS, "inline"), isAvailable: true };
  });

const trackingInput = z.object({ trackingId: z.string().min(1) });

/** Estado das ligações do número e o último impedimento da Meta (RF-14, RF-16). */
const callingStatus = base
  .use(requiredAuthMiddleware)
  .input(trackingInput)
  .handler(async ({ input, context, errors }) => {
    const organizationId = await requireManagerOfTracking(input.trackingId, context.user.id);
    if (!organizationId) throw errors.FORBIDDEN({ message: PERMISSION_DENIED_MESSAGE });
    const instance = await prisma.whatsAppInstance.findUnique({
      where: { trackingId: input.trackingId },
      select: { provider: true, callingStatus: true, callingCheckedAt: true, callingBlockedCode: true, callingBlockedAt: true, metaCoexistence: true },
    });
    if (!instance || instance.provider !== "META_CLOUD") return { isOfficial: false as const };
    const { metaCoexistence, ...calling } = instance;
    return { isOfficial: true as const, isCoexistence: metaCoexistence, ...calling };
  });

/** Liga as ligações no número pelo app da Órbita (RF-13). Erro da Meta vira aviso com como resolver (RF-15). */
const enableCalling = base
  .use(requiredAuthMiddleware)
  .input(trackingInput)
  .handler(async ({ input, context, errors }) => {
    const organizationId = await requireManagerOfTracking(input.trackingId, context.user.id);
    if (!organizationId) throw errors.FORBIDDEN({ message: PERMISSION_DENIED_MESSAGE });
    const instance = await loadOfficialCallInstance(input.trackingId);
    if (!instance) throw errors.BAD_REQUEST({ message: "Este funil não tem número da API oficial." });
    const { metaCoexistence } = await prisma.whatsAppInstance.findUniqueOrThrow({ where: { id: instance.instanceId }, select: { metaCoexistence: true } });
    if (metaCoexistence) throw errors.BAD_REQUEST({ message: COEXISTENCE_CALLS_MESSAGE });
    try {
      await enableOfficialCalling(instance.accessToken, instance.phoneNumberId);
      const status = await getOfficialCallingStatus(instance.accessToken, instance.phoneNumberId).catch(() => "ENABLED" as const);
      await prisma.whatsAppInstance.update({
        where: { id: instance.instanceId },
        data: { callingStatus: status ?? "ENABLED", callingCheckedAt: new Date() },
      });
      await clearCallingBlocked(instance.instanceId);
      return { status: status ?? "ENABLED" };
    } catch (enableError) {
      const issue = describeMetaCallError(enableError);
      await recordCallingBlocked(instance, issue);
      throw errors.BAD_REQUEST({ message: formatMetaCallIssue(issue) });
    }
  });

export const chatCallRouter = { answer, decline, giveUp, hangUp, recordingUrl, callingStatus, enableCalling };
