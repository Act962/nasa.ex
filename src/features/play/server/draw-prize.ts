import "server-only";
import prisma from "@/lib/prisma";
import { pickPrize } from "../lib/pick-prize";
import { recordPlayResultOnLead } from "./play-lead-effects";
import { sendPlayPrizeNotices } from "./play-prize-notices";
import { isOnlineModeOpen, parsePlayGameSettings } from "../lib/play-settings";
import { assignPrizeCode } from "./play-online";

// Sorteio com estoque contado no servidor (spec 0204, RF-9, RF-11, RF-12, D-3).

const MAX_DRAW_ATTEMPTS = 6;

export type DrawOutcome =
  | { kind: "won"; prize: { id: string; name: string; imageUrl: string | null; color: string | null; isLosing: boolean }; prizeCode?: string | null }
  | { kind: "sold_out" }
  | { kind: "already_played" }
  | { kind: "inactive" };

export function startOfTodayBrt(now = new Date()): Date {
  const brt = new Date(now.getTime() - 3 * 60 * 60 * 1000);
  return new Date(Date.UTC(brt.getUTCFullYear(), brt.getUTCMonth(), brt.getUTCDate(), 3, 0, 0));
}

/** Pessoa já usou as jogadas permitidas? (RF-12) */
export async function hasReachedPlayLimit(game: { id: string; playLimit: "ONCE" | "DAILY" | "UNLIMITED" }, phoneHash: string | null, exceptRoundId?: string) {
  if (!phoneHash || game.playLimit === "UNLIMITED") return false;
  const previous = await prisma.playRound.count({
    where: {
      gameId: game.id,
      phoneHash,
      status: "PLAYED",
      ...(exceptRoundId ? { id: { not: exceptRoundId } } : {}),
      ...(game.playLimit === "DAILY" ? { playedAt: { gte: startOfTodayBrt() } } : {}),
    },
  });
  return previous > 0;
}

/**
 * `onlyWinning`: sorteia só entre os prêmios de verdade (Quiz "acertou, ganhou", vencedor do Bingo).
 * `ignorePlayLimit`: partida ao vivo, onde o limite é de uma entrada por partida (spec 0205).
 */
export async function drawPrizeForRound(roundId: string, options: { onlyWinning?: boolean; ignorePlayLimit?: boolean } = {}): Promise<DrawOutcome> {
  const round = await prisma.playRound.findUniqueOrThrow({
    where: { id: roundId },
    select: {
      id: true,
      status: true,
      phoneHash: true,
      leadId: true,
      channel: true,
      prizeCode: true,
      prize: { select: { id: true, name: true, imageUrl: true, color: true, isLosing: true } },
      game: { select: { id: true, name: true, isActive: true, playLimit: true, organizationId: true, createdById: true, settings: true } },
    },
  });
  // Reenvio da mesma jogada devolve o mesmo resultado (idempotente).
  if (round.status === "PLAYED" && round.prize) return { kind: "won", prize: round.prize, prizeCode: round.prizeCode };
  // Jogada encerrada sem prêmio (esgotado, ranking, prêmio excluído depois): não há o que sortear.
  if (round.status === "PLAYED") return { kind: "already_played" };
  if (!round.game.isActive) return { kind: "inactive" };
  const isOnline = round.channel === "ONLINE";
  const online = parsePlayGameSettings(round.game.settings).online;
  // Link aberto desligado ou vencido bloqueia até cadastro já feito (spec 0207, RS-7).
  if (isOnline && !isOnlineModeOpen(online)) return { kind: "inactive" };
  // Limite de prêmios do dia no online: batido, só sai "Não foi dessa vez" (RF-6).
  const isDailyLimitReached =
    isOnline && online.dailyPrizeLimit !== null
      ? (await prisma.playRound.count({
          where: { gameId: round.game.id, channel: "ONLINE", status: "PLAYED", playedAt: { gte: startOfTodayBrt() }, prize: { isLosing: false } },
        })) >= online.dailyPrizeLimit
      : false;
  if (!options.ignorePlayLimit && (await hasReachedPlayLimit(round.game, round.phoneHash, round.id))) return { kind: "already_played" };

  for (let attempt = 0; attempt < MAX_DRAW_ATTEMPTS; attempt += 1) {
    const prizes = await prisma.playPrize.findMany({
      where: { gameId: round.game.id, isActive: true },
      select: { id: true, name: true, imageUrl: true, color: true, isLosing: true, weight: true, stockLeft: true, isActive: true },
    });
    const winningPrizes = prizes.filter((prize) => !prize.isLosing);
    const hasStockLeft = winningPrizes.some((prize) => prize.stockLeft === null || prize.stockLeft > 0);
    if (!hasStockLeft) return { kind: "sold_out" };

    const losingPrizes = prizes.filter((prize) => prize.isLosing);
    if (isDailyLimitReached && (options.onlyWinning || losingPrizes.length === 0)) return { kind: "sold_out" };
    const picked = pickPrize(isDailyLimitReached ? losingPrizes : options.onlyWinning ? winningPrizes : prizes);
    if (!picked) return { kind: "sold_out" };

    const committed = await prisma.$transaction(async (tx) => {
      if (picked.stockLeft !== null) {
        // Só desconta se ainda houver: outro totem pode ter levado o último no mesmo instante (CA-2).
        const taken = await tx.playPrize.updateMany({ where: { id: picked.id, stockLeft: { gt: 0 } }, data: { stockLeft: { decrement: 1 } } });
        if (taken.count === 0) return false;
      }
      const claimed = await tx.playRound.updateMany({
        where: { id: round.id, status: "REGISTERED" },
        data: { status: "PLAYED", prizeId: picked.id, playedAt: new Date() },
      });
      if (claimed.count === 0) throw new RoundAlreadyPlayedError();
      return true;
    }).catch((drawError: unknown) => {
      if (drawError instanceof RoundAlreadyPlayedError) return "already" as const;
      throw drawError;
    });

    if (committed === "already") return drawPrizeForRound(round.id, options);
    if (!committed) continue;

    const prize = { id: picked.id, name: picked.name, imageUrl: picked.imageUrl, color: picked.color, isLosing: picked.isLosing };
    // Código para retirar na loja: só quem ganhou de verdade pelo link aberto (RF-4).
    const prizeCode = isOnline && !prize.isLosing ? await assignPrizeCode(round.game.id, round.id) : null;
    // Efeitos no lead depois do commit, sem derrubar a jogada (regra 18).
    if (round.leadId) {
      await recordPlayResultOnLead({ leadId: round.leadId, organizationId: round.game.organizationId, actorUserId: round.game.createdById, gameName: round.game.name, prize }).catch(
        (effectError: unknown) => console.error("[orbita-play] nota/tag no lead falhou", effectError),
      );
    }
    // Aviso ao ganhar sem segurar a tela do totem (RF-20); o resultado fica gravado na jogada.
    if (round.leadId && !prize.isLosing) {
      void sendPlayPrizeNotices(round.id).catch((noticeError: unknown) => console.error("[orbita-play] aviso ao ganhar falhou", noticeError));
    }
    return { kind: "won", prize, prizeCode };
  }
  return { kind: "sold_out" };
}

class RoundAlreadyPlayedError extends Error {}
