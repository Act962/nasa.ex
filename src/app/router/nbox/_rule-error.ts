import { ORPCError } from "@orpc/server";
import { NboxRuleError, type NboxRuleErrorKind } from "@/features/nbox/server/folder-item-commands";

const RPC_CODE: Record<NboxRuleErrorKind, "NOT_FOUND" | "FORBIDDEN" | "BAD_REQUEST"> = {
  not_found: "NOT_FOUND",
  forbidden: "FORBIDDEN",
  bad_request: "BAD_REQUEST",
};

/** Roda um comando de pasta/arquivo e traduz a recusa de regra para o erro da rota. */
export async function runNboxCommand<Result>(command: () => Promise<Result>): Promise<Result> {
  try {
    return await command();
  } catch (error) {
    if (error instanceof NboxRuleError) throw new ORPCError(RPC_CODE[error.kind], { message: error.message });
    throw error;
  }
}
