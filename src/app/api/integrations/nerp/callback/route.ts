import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { IntegrationPlatform } from "@/generated/prisma/enums";
import {
  exchangeNerpCode,
  nerpPublicOrigin,
  NERP_DEFAULT_SCOPES,
} from "@/features/nerp/lib/oauth";
import { consumeState } from "@/features/integrations/lib/oauth/state-store";
import { sealNerpSecret } from "@/features/nerp/lib/credentials";

function errorRedirect(origin: string, returnUrl: string, code: string) {
  const url = new URL(returnUrl, origin);
  url.searchParams.set("nerp_error", code);
  return NextResponse.redirect(url);
}

export async function GET(req: NextRequest) {
  const origin = nerpPublicOrigin();
  const url = new URL(req.url);
  const code = url.searchParams.get("code");
  const stateRaw = url.searchParams.get("state");
  const remoteError = url.searchParams.get("error");

  // Fallback de erro antes de conseguir resolver o state aponta pra /apps —
  // garante que o usuário sempre volta pro card do NERP, mesmo quando perdemos
  // o `returnUrl` original.
  if (remoteError) {
    return errorRedirect(origin, "/apps", remoteError);
  }
  if (!code || !stateRaw) {
    return errorRedirect(origin, "/apps", "missing_code_or_state");
  }

  const state = await consumeState(stateRaw);
  if (!state || state.provider !== "nerp") {
    return errorRedirect(origin, "/apps", "invalid_state");
  }

  try {
    const creds = await exchangeNerpCode(code);
    // A escolha de funcionalidades sobrevive a reconectar (spec 0199, RF-10).
    const previous = await prisma.platformIntegration.findUnique({
      where: { organizationId_platform: { organizationId: state.orgId, platform: IntegrationPlatform.NERP } },
      select: { config: true },
    });
    const previousFeatures = ((previous?.config ?? {}) as { enabledFeatures?: unknown }).enabledFeatures;
    const keptFeatures = Array.isArray(previousFeatures) ? { enabledFeatures: previousFeatures } : {};

    await prisma.platformIntegration.upsert({
      where: {
        organizationId_platform: {
          organizationId: state.orgId,
          platform: IntegrationPlatform.NERP,
        },
      },
      create: {
        organizationId: state.orgId,
        platform: IntegrationPlatform.NERP,
        isActive: true,
        config: {
          apiKey: creds.apiKey,
          ...sealNerpSecret(creds.secret),
          nerpOrgId: creds.nerpOrgId,
          scopes: creds.scopes ?? [...NERP_DEFAULT_SCOPES],
          connectedAt: new Date().toISOString(),
          consentByUserId: state.userId,
        },
        lastSyncAt: new Date(),
      },
      update: {
        isActive: true,
        config: {
          apiKey: creds.apiKey,
          ...sealNerpSecret(creds.secret),
          nerpOrgId: creds.nerpOrgId,
          scopes: creds.scopes ?? [...NERP_DEFAULT_SCOPES],
          connectedAt: new Date().toISOString(),
          consentByUserId: state.userId,
          ...keptFeatures,
        },
        lastSyncAt: new Date(),
        lastErrorAt: null,
        lastErrorMessage: null,
      },
    });

    const target = new URL(state.returnUrl, origin);
    target.searchParams.set("nerp_connected", "1");
    // Primeira conexão (sem escolha salva): a tela abre a escolha de funcionalidades (RF-3).
    if (!Array.isArray(previousFeatures)) target.searchParams.set("nerp_choose_features", "1");
    return NextResponse.redirect(target);
  } catch (err) {
    console.error("[nerp/callback] exchange falhou:", err);
    return errorRedirect(origin, state.returnUrl || "/apps", "exchange_failed");
  }
}
