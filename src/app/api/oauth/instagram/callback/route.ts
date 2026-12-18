import { NextResponse, type NextRequest } from "next/server";
import { resolvePublicOrigin } from "@/lib/public-origin";
import { isOrgAdmin } from "@/app/router/comments/_shared";
import { consumeState } from "@/features/integrations/lib/oauth/state-store";
import { completeUnifiedLogin } from "@/features/social-accounts/server/instagram-unified-login";
import { socialLogger } from "@/modules/social";

/** Retorno do login unificado do Instagram (spec 0184, RF-2): conecta as contas e volta para a tela. */

const FALLBACK_RETURN_PATH = "/integrations/instagram";

export async function GET(request: NextRequest) {
  const origin = resolvePublicOrigin();
  const { searchParams } = new URL(request.url);
  const code = searchParams.get("code");
  const stateFromQuery = searchParams.get("state");

  const state = stateFromQuery ? await consumeState(stateFromQuery) : null;
  const returnPath = state?.provider === "instagram-unified" ? state.returnUrl : FALLBACK_RETURN_PATH;
  const destination = new URL(returnPath, origin);
  const redirectWithError = (message: string) => {
    destination.searchParams.set("instagram_error", message);
    return NextResponse.redirect(destination);
  };

  // Cliente cancelou ou recusou na janela da Meta (CB-1).
  const metaError = searchParams.get("error_description") || searchParams.get("error");
  if (metaError) return redirectWithError(metaError);
  if (!state || state.provider !== "instagram-unified") return redirectWithError("O login expirou. Tente de novo.");
  if (!code) return redirectWithError("A Meta não devolveu a autorização. Tente de novo.");
  // O papel pode ter mudado entre abrir a janela e voltar dela.
  if (!(await isOrgAdmin(state.orgId, state.userId))) {
    return redirectWithError("Apenas owner ou admin podem conectar o Instagram.");
  }

  try {
    const outcome = await completeUnifiedLogin({ organizationId: state.orgId, userId: state.userId, code });
    if (outcome.connectedHandles.length > 0) {
      destination.searchParams.set("instagram_connected", outcome.connectedHandles.join(", "));
    }
    if (outcome.failures.length > 0) {
      destination.searchParams.set(
        "instagram_error",
        outcome.failures.map((failure) => `${failure.handle}: ${failure.reason}`).join(" · "),
      );
    }
    return NextResponse.redirect(destination);
  } catch (error) {
    socialLogger.error("Falha no login unificado do Instagram", {
      organizationId: state.orgId,
      error: error instanceof Error ? error.message : String(error),
    });
    return redirectWithError(error instanceof Error ? error.message : "Não deu para conectar o Instagram.");
  }
}
