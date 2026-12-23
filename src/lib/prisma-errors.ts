import { Prisma } from "@/generated/prisma/client";

/**
 * Outra transação serializável gravou no mesmo instante. Com o adaptador `pg` o Postgres (40001) às vezes chega
 * como `DriverAdapterError`, e não como o P2034 do Prisma: conferir só o P2034 deixa o conflito virar erro 500.
 */
export function isSerializationConflict(error: unknown): boolean {
  if (error instanceof Prisma.PrismaClientKnownRequestError) return error.code === "P2034";
  if (error instanceof Error && error.name === "DriverAdapterError") {
    const cause = (error as Error & { cause?: { kind?: string; originalCode?: string } }).cause;
    return cause?.kind === "TransactionWriteConflict" || cause?.originalCode === "40001";
  }
  return false;
}
