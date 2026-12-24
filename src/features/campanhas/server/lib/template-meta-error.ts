import "server-only";
import { ORPCError } from "@orpc/server";
import type { MetaApiError } from "@/http/whats-oficial/types";

const DUPLICATE_NAME_SUBCODE = 2388024;
const EXPIRED_TOKEN_CODE = 190;

/** Recusa da Meta vira mensagem que a pessoa consegue ler; qualquer outro erro segue como veio. */
export function toTemplateError(error: unknown): unknown {
  const metaError = (error as { metaError?: MetaApiError["error"] } | null)?.metaError;
  if (!metaError) return error;

  if (metaError.error_subcode === DUPLICATE_NAME_SUBCODE) {
    return new ORPCError("BAD_REQUEST", {
      message: "Já existe um modelo com esse nome neste idioma. Use outro nome.",
    });
  }
  if (metaError.code === EXPIRED_TOKEN_CODE) {
    return new ORPCError("BAD_REQUEST", {
      message: "A conexão deste número com a Meta expirou. Reconecte o número e tente de novo.",
    });
  }
  const detail =
    metaError.error_user_msg ?? metaError.error_data?.details ?? metaError.message;
  return new ORPCError("BAD_REQUEST", { message: `A Meta recusou o modelo: ${detail}` });
}
