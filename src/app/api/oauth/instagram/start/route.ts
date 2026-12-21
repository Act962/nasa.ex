import { NextResponse, type NextRequest } from "next/server";
import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { resolvePublicOrigin } from "@/lib/public-origin";
import { isOrgAdmin } from "@/app/router/comments/_shared";
import { encodeState, setStateCookie } from "@/features/integrations/lib/oauth/state-store";
import { buildUnifiedLoginUrl, readUnifiedLoginConfig } from "@/features/social-accounts/server/instagram-unified-login";

/** Abre a janela do login unificado do Instagram (spec 0184, RF-1). */

const DEFAULT_RETURN_PATH = "/integrations/instagram";

/**
 * Só caminho interno: evita usar o retorno do login para mandar o usuário a outro site.
 * Confere pela URL montada, porque `/\evil.com` vira `https://evil.com` no parser do navegador.
 */
function toSafeReturnPath(rawReturnUrl: string | null, origin: string): string {
  if (!rawReturnUrl || !rawReturnUrl.startsWith("/")) return DEFAULT_RETURN_PATH;
  try {
    const resolved = new URL(rawReturnUrl, origin);
    if (resolved.origin !== new URL(origin).origin) return DEFAULT_RETURN_PATH;
    return `${resolved.pathname}${resolved.search}`;
  } catch {
    return DEFAULT_RETURN_PATH;
  }
}

export async function GET(request: NextRequest) {
  const origin = resolvePublicOrigin();
  const { searchParams } = new URL(request.url);
  const returnPath = toSafeReturnPath(searchParams.get("returnUrl"), origin);
  const redirectWithError = (message: string) => {
    const destination = new URL(returnPath, origin);
    destination.searchParams.set("instagram_error", message);
    return NextResponse.redirect(destination);
  };

  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user?.id) return NextResponse.redirect(new URL("/sign-in", origin));

  // O Planner é multi-cliente: a conta pode ser de outra empresa do usuário, não da ativa.
  const organizationId = searchParams.get("organizationId") || session.session?.activeOrganizationId;
  if (!organizationId) return redirectWithError("Escolha uma empresa antes de conectar.");
  if (!(await isOrgAdmin(organizationId, session.user.id))) {
    return redirectWithError("Apenas owner ou admin podem conectar o Instagram.");
  }

  const config = readUnifiedLoginConfig();
  if (!config) return redirectWithError("A conexão do Instagram ainda não está configurada na plataforma.");

  const state = encodeState({
    orgId: organizationId,
    userId: session.user.id,
    provider: "instagram-unified",
    returnUrl: returnPath,
  });
  await setStateCookie(state);
  return NextResponse.redirect(buildUnifiedLoginUrl(config, state));
}
