import "server-only";
import { resolvePublicOrigin } from "@/lib/public-origin";
import {
  createGatewayForCredentials,
  generateWebhookPathToken,
  socialLogger,
  socialRepositoriesForOrganization,
} from "@/modules/social";
import { connectChannel, MAX_CHANNELS_PER_PROVIDER } from "@/modules/social/application/connect-channel";

/**
 * Conexão do Instagram pelo login unificado do app ÓRBITA HUB SOCIAL (spec 0184).
 * Separado do app do WhatsApp de propósito: `META_APP_ID`/`META_APP_SECRET` não são lidos aqui.
 */

const GRAPH_URL = "https://graph.facebook.com/v27.0";
const REQUEST_TIMEOUT_MS = 10_000;
/** Contas conectadas ao mesmo tempo na volta do login: mantém a volta rápida sem rajada na Meta. */
const CONNECT_BATCH_SIZE = 5;
export const UNIFIED_LOGIN_CALLBACK_PATH = "/api/oauth/instagram/callback";

type UnifiedLoginConfig = { appId: string; appSecret: string; configId: string };

/** Fail-closed (RNF-1): sem as quatro variáveis o botão some e o início do login recusa. */
export function readUnifiedLoginConfig(): UnifiedLoginConfig | null {
  const appId = process.env.META_SOCIAL_APP_ID?.trim();
  const appSecret = process.env.META_SOCIAL_APP_SECRET?.trim();
  const configId = process.env.META_SOCIAL_LOGIN_CONFIG_ID?.trim();
  if (!appId || !appSecret || !configId || !process.env.META_WEBHOOK_VERIFY_TOKEN) return null;
  return { appId, appSecret, configId };
}

export function isUnifiedLoginConfigured(): boolean {
  return readUnifiedLoginConfig() !== null;
}

/** Tem que ser igual ao endereço salvo na configuração da Meta, senão a troca do código falha. */
export function unifiedLoginRedirectUri(): string {
  return `${resolvePublicOrigin()}${UNIFIED_LOGIN_CALLBACK_PATH}`;
}

export function buildUnifiedLoginUrl(config: UnifiedLoginConfig, state: string): string {
  const params = new URLSearchParams({
    client_id: config.appId,
    config_id: config.configId,
    redirect_uri: unifiedLoginRedirectUri(),
    response_type: "code",
    state,
  });
  return `https://www.facebook.com/dialog/oauth?${params.toString()}`;
}

async function getGraphJson<T>(path: string, params: Record<string, string>): Promise<T> {
  const url = `${GRAPH_URL}${path}?${new URLSearchParams(params).toString()}`;
  const response = await fetch(url, { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
  const responseBody = (await response.json().catch(() => null)) as { error?: { message?: string } } | null;
  if (!response.ok) {
    throw new Error(responseBody?.error?.message ?? `A Meta respondeu ${response.status}`);
  }
  return responseBody as T;
}

async function exchangeCodeForAccessToken(config: UnifiedLoginConfig, code: string): Promise<string> {
  const result = await getGraphJson<{ access_token?: string }>("/oauth/access_token", {
    client_id: config.appId,
    client_secret: config.appSecret,
    redirect_uri: unifiedLoginRedirectUri(),
    code,
  });
  if (!result.access_token) throw new Error("A Meta não devolveu o acesso.");
  return result.access_token;
}

async function fetchClientBusinessId(accessToken: string): Promise<string | undefined> {
  const result = await getGraphJson<{ client_business_id?: string }>("/me", {
    fields: "client_business_id",
    access_token: accessToken,
  });
  return result.client_business_id;
}

async function fetchAssignedInstagramAccounts(accessToken: string): Promise<{ id: string; username?: string }[]> {
  const result = await getGraphJson<{ data?: { id: string; username?: string }[] }>("/me/assigned_instagram_accounts", {
    fields: "id,username",
    limit: String(MAX_CHANNELS_PER_PROVIDER),
    access_token: accessToken,
  });
  return result.data ?? [];
}

export type UnifiedLoginOutcome = {
  connectedHandles: string[];
  failures: { handle: string; reason: string }[];
};

/**
 * Troca o código e conecta cada conta que o cliente compartilhou na janela da Meta (RF-2).
 * Uma conta que falha (limite, já de outra empresa) não impede as outras (CB-4, CB-7).
 */
export async function completeUnifiedLogin(input: {
  organizationId: string;
  userId: string;
  code: string;
}): Promise<UnifiedLoginOutcome> {
  const config = readUnifiedLoginConfig();
  if (!config) throw new Error("A conexão do Instagram não está configurada na plataforma.");

  const accessToken = await exchangeCodeForAccessToken(config, input.code);
  const [clientBusinessId, instagramAccounts] = await Promise.all([
    fetchClientBusinessId(accessToken).catch(() => undefined),
    fetchAssignedInstagramAccounts(accessToken),
  ]);
  if (instagramAccounts.length === 0) {
    throw new Error("Nenhuma conta do Instagram foi compartilhada na janela da Meta.");
  }

  const { channels } = socialRepositoriesForOrganization(input.organizationId);
  const outcome: UnifiedLoginOutcome = { connectedHandles: [], failures: [] };

  // Uma empresa não passa do teto de contas por rede; acima disso cada uma falharia no limite.
  const accountsToConnect = instagramAccounts.slice(0, MAX_CHANNELS_PER_PROVIDER);
  const connectAccount = async (instagramAccount: { id: string; username?: string }) => {
    const handle = instagramAccount.username ? `@${instagramAccount.username}` : instagramAccount.id;
    try {
      const result = await connectChannel(
        {
          provider: "INSTAGRAM",
          externalAccountId: instagramAccount.id,
          credentials: { authMode: "UNIFIED_LOGIN", accessToken, appSecret: "", verifyToken: "", clientBusinessId },
          connectedById: input.userId,
        },
        {
          channels,
          gateway: createGatewayForCredentials("INSTAGRAM", instagramAccount.id, accessToken, undefined, { clientBusinessId }),
          generateWebhookPathToken,
        },
      );
      if (!result.subscribed) {
        socialLogger.warn("Instagram conectado pelo login unificado sem inscrição nos eventos", {
          channelId: result.channel.id,
          error: result.subscriptionError,
        });
      }
      outcome.connectedHandles.push(handle);
    } catch (error) {
      outcome.failures.push({ handle, reason: error instanceof Error ? error.message : "Falha ao conectar." });
    }
  };

  // Em lotes, não uma a uma: com várias contas a volta do login não pode ficar minutos esperando a Meta.
  for (let batchStart = 0; batchStart < accountsToConnect.length; batchStart += CONNECT_BATCH_SIZE) {
    await Promise.all(accountsToConnect.slice(batchStart, batchStart + CONNECT_BATCH_SIZE).map(connectAccount));
  }
  return outcome;
}
