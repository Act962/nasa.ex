import "server-only";
import { Prisma } from "@/generated/prisma/client";

const MAX_ATTEMPTS = 3;

/**
 * Número sequencial por empresa (proposta, contrato): a leitura do maior número e a gravação correm numa transação
 * serializável, e o conflito de duas criações ao mesmo tempo (P2034, ou P2002 na chave única) tenta de novo.
 */
export async function withSequentialNumber<Result>(create: (isolationLevel: Prisma.TransactionIsolationLevel) => Promise<Result>): Promise<Result> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await create(Prisma.TransactionIsolationLevel.Serializable);
    } catch (error) {
      const isRace = error instanceof Prisma.PrismaClientKnownRequestError && (error.code === "P2034" || error.code === "P2002");
      if (!isRace || attempt >= MAX_ATTEMPTS) throw error;
    }
  }
}
