import { ORPCError } from "@orpc/client";

// Separa "o servidor recusou" de "a internet falhou": totem e celular não podem tratar os dois igual.

/** O pedido está errado e reenviar não resolve. */
export function isRejectedRequest(requestError: unknown): requestError is ORPCError<string, unknown> {
  return requestError instanceof ORPCError && (requestError.code === "BAD_REQUEST" || requestError.code === "UNPROCESSABLE_CONTENT");
}

/** O aparelho ou o jogador perdeu o acesso. */
export function isAccessRevoked(requestError: unknown): boolean {
  return requestError instanceof ORPCError && requestError.code === "UNAUTHORIZED";
}

/** O servidor respondeu com erro (diferente de falta de conexão). */
export function isServerFailure(requestError: unknown): boolean {
  return requestError instanceof ORPCError;
}
