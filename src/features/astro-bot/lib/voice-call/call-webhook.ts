import "server-only";
import { z } from "zod";
import { sendOfficialCallAction } from "@/http/whats-oficial/calls";
import { resolveBotGate } from "../webhook-handler";
import { isCallEnabledForTracking } from "./call-config";
import { TrackingProviderBotChannel } from "../tracking-provider-channel";
import {
  CLIENT_TEXT_ONLY_MESSAGE,
  answerCall,
  countActiveCallsFor,
  endCall,
  hasActiveCallFor,
  type CallInstance,
} from "./call-session";
import { prepareClientCall } from "./client-call";
import { inngest } from "@/inngest/client";
import { isHumanCallsEnabled } from "@/features/tracking-chat/lib/human-call/human-call-events";
import {
  endHumanCallFromMeta,
  giveUpHumanCall,
  loadCallCapabilities,
  loadOfficialCallInstance,
  markHandedCallAsMissed,
  recordMissedTeamCall,
  ringTeamForCall,
} from "@/features/tracking-chat/server/human-call/human-call-service";

/** Cada chamada mantém conexões de áudio abertas no servidor (spec 0087, RS-7). */
const MAX_SIMULTANEOUS_CALLS_PER_ORGANIZATION = 5;

/**
 * Eventos de chamada do webhook oficial (campo `calls`), spec 0086.
 *
 * Tratado à parte das mensagens: nada aqui toca o caminho que grava conversas.
 * Quem chama esta função já conferiu a assinatura do webhook.
 */

const callEventSchema = z.object({
  id: z.string(),
  from: z.string().optional(),
  event: z.string(),
  direction: z.string().optional(),
  session: z.object({ sdp_type: z.string(), sdp: z.string() }).optional(),
  /** Gravação pronta (spec 0202, RF-21): a Meta manda o id do áudio para baixar. */
  call_recording: z
    .object({ audio: z.object({ id: z.string(), mime_type: z.string().optional() }).optional() })
    .passthrough()
    .optional(),
});

const callsWebhookSchema = z.object({
  entry: z.array(
    z.object({
      changes: z.array(z.object({ field: z.string(), value: z.object({ calls: z.array(callEventSchema).optional() }).passthrough() })),
    }),
  ),
});

type CallEvent = z.infer<typeof callEventSchema>;

/** Devolve os eventos de chamada do corpo, ou `null` quando o webhook não é de chamada. */
export function extractCallEvents(rawPayload: unknown): CallEvent[] | null {
  const parsed = callsWebhookSchema.safeParse(rawPayload);
  if (!parsed.success) return null;
  const callChanges = parsed.data.entry.flatMap((entry) => entry.changes).filter((change) => change.field === "calls");
  if (callChanges.length === 0) return null;
  return callChanges.flatMap((change) => change.value.calls ?? []);
}

async function handleIncomingCall(callEvent: CallEvent, instance: CallInstance): Promise<string> {
  const rejectSilently = async (reason: string) => {
    await sendOfficialCallAction(instance.accessToken, instance.phoneNumberId, { callId: callEvent.id, action: "reject" }).catch(
      (rejectError: unknown) =>
        console.warn("[astro-bot/chamada] recusa falhou:", rejectError instanceof Error ? rejectError.message.slice(0, 200) : "erro"),
    );
    return `rejected:${reason}`;
  };

  // Funil que chama a equipe não depende da chave do Astro no ambiente (spec 0202, RF-1).
  const capabilities = isHumanCallsEnabled() ? await loadCallCapabilities(instance.trackingId) : null;
  const isTeamRoute = capabilities !== null && capabilities.voiceCallAnsweredBy !== "astro";
  const isAstroEnabled = isCallEnabledForTracking(instance.trackingId);
  if (!isTeamRoute && !isAstroEnabled) return rejectSilently("disabled");
  if (callEvent.direction !== "USER_INITIATED" || callEvent.session?.sdp_type !== "offer" || !callEvent.from) {
    return rejectSilently("unsupported_call");
  }
  // Mesmo portão do texto: só membro vinculado, com o Astro ativo neste tracking (RF-2, RS-1).
  const gate = await resolveBotGate({
    phone: callEvent.from,
    trackingId: instance.trackingId,
    trackingOrganizationId: instance.organizationId,
  });
  // Com o Astro desligado neste funil, quem é da equipe segue o caminho de qualquer cliente: toca para os colegas.
  if (!gate.allowed || !gate.binding || !isAstroEnabled) {
    const clientCall = callEvent as CallEvent & { from: string; session: { sdp: string } };
    if (isTeamRoute && capabilities) {
      const teamOutcome = await ringTeam(clientCall, instance, capabilities);
      if (teamOutcome === "ringing") return "ringing_team";
      if (teamOutcome === "already_handled") return "ignored:repeated_connect";
      if (capabilities.voiceCallAnsweredBy === "team" || !isAstroEnabled) {
        await recordTeamMiss(clientCall, instance, capabilities);
        return rejectSilently("no_team_available");
      }
    }
    return handleClientCall(clientCall, instance, rejectSilently);
  }
  if (hasActiveCallFor(gate.binding.id)) return rejectSilently("already_in_call");

  const outcome = await answerCall({
    metaCallId: callEvent.id,
    sdpOffer: callEvent.session.sdp,
    callerPhone: callEvent.from,
    instance,
    binding: gate.binding,
  });
  return outcome.answered ? "answered" : `failed:${outcome.reason}`;
}

async function ringTeam(
  callEvent: CallEvent & { from: string; session: { sdp: string } },
  instance: CallInstance,
  capabilities: Awaited<ReturnType<typeof loadCallCapabilities>>,
): Promise<Awaited<ReturnType<typeof ringTeamForCall>>> {
  const officialInstance = await loadOfficialCallInstance(instance.trackingId);
  if (!officialInstance) return "nobody";
  return ringTeamForCall({
    instance: officialInstance,
    metaCallId: callEvent.id,
    sdpOffer: callEvent.session.sdp,
    callerPhone: callEvent.from,
    callerName: null,
    capabilities,
  });
}

async function recordTeamMiss(
  callEvent: CallEvent & { from: string; session: { sdp: string } },
  instance: CallInstance,
  capabilities: Awaited<ReturnType<typeof loadCallCapabilities>>,
): Promise<void> {
  const officialInstance = await loadOfficialCallInstance(instance.trackingId);
  if (!officialInstance) return;
  await recordMissedTeamCall({
    instance: officialInstance,
    metaCallId: callEvent.id,
    sdpOffer: callEvent.session.sdp,
    callerPhone: callEvent.from,
    callerName: null,
    capabilities,
  }).catch((recordError: unknown) => console.warn("[ligacao] ligação perdida não gravada:", recordError instanceof Error ? recordError.message.slice(0, 200) : "erro"));
}

/** Ninguém da equipe atendeu e o funil passa para o Astro (spec 0202, RF-11): mesma oferta de áudio da Meta. */
async function handOffRingingCallToAstro(params: { trackingId: string; metaCallId: string; sdpOffer: string; callerPhone: string }): Promise<string> {
  const officialInstance = await loadOfficialCallInstance(params.trackingId).catch(() => null);
  if (!officialInstance) return "no_instance";
  const instance: CallInstance = {
    accessToken: officialInstance.accessToken,
    phoneNumberId: officialInstance.phoneNumberId,
    trackingId: officialInstance.trackingId,
    organizationId: officialInstance.organizationId,
  };
  const rejectSilently = async (reason: string) => {
    await sendOfficialCallAction(instance.accessToken, instance.phoneNumberId, { callId: params.metaCallId, action: "reject" }).catch(() => undefined);
    return `rejected:${reason}`;
  };
  const outcome = await handleClientCall(
    { id: params.metaCallId, from: params.callerPhone, event: "connect", direction: "USER_INITIATED", session: { sdp_type: "offer", sdp: params.sdpOffer } },
    instance,
    rejectSilently,
  ).catch((handOffError: unknown) => {
    console.warn("[ligacao] o Astro não assumiu a ligação:", handOffError instanceof Error ? handOffError.message.slice(0, 200) : "erro");
    return rejectSilently("hand_off_failed");
  });
  return outcome;
}

/** Fim do toque sem ninguém atender: fica perdida ou vai para o Astro. Só o primeiro que chamar age (navegador ou Inngest). */
export async function finishUnansweredTeamCall(params: { organizationId: string; messageId: string; isForced?: boolean }): Promise<{ handedToAstro: boolean }> {
  const { handOffToAstro } = await giveUpHumanCall(params);
  if (!handOffToAstro) return { handedToAstro: false };
  const outcome = await handOffRingingCallToAstro(handOffToAstro);
  if (outcome === "answered_client") return { handedToAstro: true };
  await markHandedCallAsMissed(handOffToAstro.metaCallId);
  return { handedToAstro: false };
}

/** Quem ligou não é da equipe: é cliente. Atende com o agente do atendimento, se o tracking tiver a opção ligada. */
async function handleClientCall(
  callEvent: CallEvent & { from: string; session: { sdp: string } },
  instance: CallInstance,
  rejectSilently: (reason: string) => Promise<string>,
): Promise<string> {
  const decision = await prepareClientCall({ instance, callerPhone: callEvent.from });
  if (!decision.canAnswer) {
    const outcome = await rejectSilently(decision.reason);
    if (decision.shouldSendTextOnlyNotice) {
      await new TrackingProviderBotChannel(instance.trackingId)
        .sendText(callEvent.from, CLIENT_TEXT_ONLY_MESSAGE, { isImmediate: true })
        .catch(() => undefined);
    }
    return outcome;
  }
  if (hasActiveCallFor(decision.persona.callerKey)) return rejectSilently("already_in_call");
  if (countActiveCallsFor(instance.organizationId) >= MAX_SIMULTANEOUS_CALLS_PER_ORGANIZATION) return rejectSilently("organization_busy");
  const outcome = await answerCall({
    metaCallId: callEvent.id,
    sdpOffer: callEvent.session.sdp,
    callerPhone: callEvent.from,
    instance,
    client: decision.persona,
  });
  return outcome.answered ? "answered_client" : `failed:${outcome.reason}`;
}

export async function handleOfficialCallEvents(callEvents: CallEvent[], instance: CallInstance): Promise<string[]> {
  const outcomes: string[] = [];
  for (const callEvent of callEvents) {
    if (callEvent.event === "connect") {
      outcomes.push(await handleIncomingCall(callEvent, instance));
    } else if (callEvent.call_recording?.audio?.id) {
      await inngest.send({
        name: "calls/recording.available",
        data: {
          metaCallId: callEvent.id,
          mediaId: callEvent.call_recording.audio.id,
          mimeType: callEvent.call_recording.audio.mime_type ?? "audio/ogg",
          trackingId: instance.trackingId,
        },
      });
      outcomes.push("recording_queued");
    } else if (callEvent.event === "terminate") {
      // A Meta já encerrou: só fecha o nosso lado e registra.
      if (await endHumanCallFromMeta(callEvent.id)) {
        outcomes.push("terminated_team");
        continue;
      }
      await endCall(callEvent.id, { terminateOnMeta: false, reason: "encerrada_pela_meta" });
      outcomes.push("terminated");
    } else {
      outcomes.push(`ignored:${callEvent.event}`);
    }
  }
  return outcomes;
}
