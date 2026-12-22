import "server-only";
import { channelLookup, getInboundTranslator, socialLogger } from "@/modules/social";
import { isPlatformAppChannel, type ChannelAuthModeValue } from "@/modules/social/domain/types";
import { dispatchInstagramEventsByAccount } from "./instagram-event-dispatch";

/**
 * Eventos do Instagram que chegam pelos apps da Meta da plataforma (specs 0061 e 0184).
 * Chamado pelo webhook dedicado e pelo webhook antigo do Instagram — a Meta aceita uma URL
 * por objeto, então qualquer uma das duas que estiver configurada no app atende o Comments.
 *
 * Dois apps assinam aqui: o da conexão da Meta (`META_APP_SECRET`) e o ÓRBITA HUB SOCIAL
 * (`META_SOCIAL_APP_SECRET`). A assinatura diz de qual app o evento veio, e cada app só
 * alimenta as contas do seu modo de conexão (spec 0184, CA-3).
 */
function resolveSigningAuthMode(input: { rawBody: string; signatureHeader: string | null }): ChannelAuthModeValue | null {
  const translator = getInboundTranslator("INSTAGRAM");
  const candidates: { authMode: ChannelAuthModeValue; appSecret: string | undefined }[] = [
    { authMode: "META_LOGIN", appSecret: process.env.META_APP_SECRET },
    { authMode: "UNIFIED_LOGIN", appSecret: process.env.META_SOCIAL_APP_SECRET },
  ];
  for (const candidate of candidates) {
    if (!candidate.appSecret) continue;
    if (translator.verifySignature({ ...input, appSecret: candidate.appSecret })) return candidate.authMode;
  }
  return null;
}

type DeliveryShape = { entry?: { id?: string; messaging?: Record<string, unknown>[]; changes?: { field?: string }[] }[] };

const MAX_LOGGED_ENTRIES = 10;

/** Conta e tipo de cada aviso, sem texto nem remetente: é conversa de cliente e não vai para o log. */
function describeDelivery(payload: unknown) {
  const entries = (payload as DeliveryShape | null)?.entry ?? [];
  return entries.slice(0, MAX_LOGGED_ENTRIES).map((entry) => {
    const messagingKinds = (entry.messaging ?? []).map((item) =>
      Object.keys(item).filter((key) => !["sender", "recipient", "timestamp"].includes(key)).join("+"),
    );
    const changedFields = (entry.changes ?? []).map((change) => change.field);
    return `conta=${entry.id} messaging=[${messagingKinds}] changes=[${changedFields}]`;
  });
}

export async function processMetaCommentsWebhook(input: {
  rawBody: string;
  signatureHeader: string | null;
}): Promise<"processed" | "invalid_signature" | "invalid_json"> {
  const signingAuthMode = resolveSigningAuthMode(input);
  if (!signingAuthMode) return "invalid_signature";

  let payload: unknown;
  try {
    payload = JSON.parse(input.rawBody);
  } catch {
    return "invalid_json";
  }

  const events = getInboundTranslator("INSTAGRAM").parse(payload);
  const acceptedAccountIds: string[] = [];
  // Conta conectada pelo passo a passo manual é de outro app e tem a própria rota (CA-6).
  await dispatchInstagramEventsByAccount(events, (channel) => {
    const isAccepted = channel.credentials.authMode === signingAuthMode;
    if (isAccepted) acceptedAccountIds.push(channel.externalAccountId);
    return isAccepted;
  });
  socialLogger.info("Webhook do Instagram recebido", {
    signingAuthMode,
    eventCount: events.length,
    acceptedAccountIds,
    delivery: describeDelivery(payload),
  });
  return "processed";
}

/** Para o webhook antigo: nunca derruba o fluxo de leads por DM. */
/** Contas conectadas pela plataforma: o tracking-chat recebe as DMs por aqui, e o webhook antigo deixa de duplicar (spec 0062, RF-8). */
export async function isMetaLoginInstagramAccount(externalAccountId: string): Promise<boolean> {
  const found = await channelLookup.findByExternalAccountId("INSTAGRAM", externalAccountId).catch(() => null);
  return isPlatformAppChannel(found?.channel.credentials.authMode);
}

export async function processMetaCommentsWebhookSafely(input: { rawBody: string; signatureHeader: string | null }) {
  try {
    const outcome = await processMetaCommentsWebhook(input);
    if (outcome === "invalid_signature" && (process.env.META_APP_SECRET || process.env.META_SOCIAL_APP_SECRET)) {
      socialLogger.warn("Webhook do Instagram sem assinatura válida da Meta; Comments ignorou o lote");
    }
  } catch (error) {
    socialLogger.error("Falha no Comments dentro do webhook do Instagram", {
      error: error instanceof Error ? error.message : String(error),
    });
  }
}
