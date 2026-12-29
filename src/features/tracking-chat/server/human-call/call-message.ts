import "server-only";
import prisma from "@/lib/prisma";

// A mensagem da ligação é escrita por três caminhos (equipe, transcrição do Astro e gravação): cada um muda só a
// própria chave do `metadata`, no banco, para um não apagar o que o outro gravou.

export type CallMessagePatch = Record<string, unknown>;
export type CallMessageBody = { status: string; durationSec: number | null };

export function callMessageIdFor(metaCallId: string): string {
  return `wa-call-${metaCallId}`;
}

/** Junta o trecho ao `metadata`. Com `expectedStatus`, só grava se a ligação ainda estiver nesse estado. Devolve se gravou. */
export async function mergeCallMessage(
  messageId: string,
  patch: CallMessagePatch,
  options: { body?: CallMessageBody; expectedStatus?: string } = {},
): Promise<boolean> {
  const body = options.body ? JSON.stringify({ type: "voice", ...options.body }) : null;
  const expectedStatus = options.expectedStatus ?? null;
  const updatedCount = await prisma.$executeRaw`
    UPDATE "messages"
    SET "metadata" = (CASE WHEN jsonb_typeof("metadata") = 'object' THEN "metadata" ELSE '{}'::jsonb END) || ${JSON.stringify(patch)}::jsonb,
        "body" = COALESCE(${body}::text, "body")
    WHERE "message_id" = ${messageId}
      AND (${expectedStatus}::text IS NULL OR "metadata" #>> '{humanCall,status}' = ${expectedStatus}::text)`;
  return updatedCount > 0;
}
