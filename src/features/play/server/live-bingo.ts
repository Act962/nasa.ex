import "server-only";
import prisma from "@/lib/prisma";
import { drawNextBingoNumber, hasBingo, isValidBingoCard } from "../lib/bingo-card";
import { parsePlayGameSettings } from "../lib/play-settings";
import { drawPrizeForRound, type DrawOutcome } from "./draw-prize";
import { BINGO_CLAIM_COOLDOWN_MS, lockPlayRound, notifyLiveChanged, readLiveData, toLiveJson, type LiveSessionRow } from "./live-session";

// Bingo ao vivo (spec 0205, RF-6 e RF-7): sorteio sem repetir, cartela conferida no servidor, um vencedor por vez.

export type BingoDrawOutcome = { kind: "drawn"; number: number } | { kind: "not_running" } | { kind: "all_drawn" };

/** Dois toques seguidos no "Sortear" não sorteiam dois números: a linha da partida fica travada. */
export async function drawBingoNumber(sessionId: string): Promise<BingoDrawOutcome> {
  const outcome = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM play_live_sessions WHERE id = ${sessionId} FOR UPDATE`;
    const session = await tx.playLiveSession.findUniqueOrThrow({ where: { id: sessionId }, select: { status: true, drawnNumbers: true } });
    if (session.status !== "RUNNING") return { kind: "not_running" as const };
    const number = drawNextBingoNumber(session.drawnNumbers);
    if (number === null) return { kind: "all_drawn" as const };
    await tx.playLiveSession.update({ where: { id: sessionId }, data: { drawnNumbers: { push: number } } });
    return { kind: "drawn" as const, number };
  });
  if (outcome.kind === "drawn") void notifyLiveChanged(sessionId);
  return outcome;
}

/** Marcação manual: só a casa da própria cartela. A conferência ainda exige que o número tenha saído. */
export async function toggleBingoMark(roundId: string, number: number): Promise<{ marked: number[] }> {
  return prisma.$transaction(async (tx) => {
    await lockPlayRound(tx, roundId);
    const round = await tx.playRound.findUniqueOrThrow({ where: { id: roundId }, select: { liveData: true } });
    const data = readLiveData(round.liveData);
    const isOnCard = isValidBingoCard(data.card) && data.card.some((row) => row.includes(number));
    if (!isOnCard || number <= 0) return { marked: data.marked ?? [] };
    const current = new Set(data.marked ?? []);
    if (current.has(number)) current.delete(number);
    else current.add(number);
    const marked = [...current];
    await tx.playRound.update({ where: { id: roundId }, data: { liveData: toLiveJson({ ...data, marked }) } });
    return { marked };
  });
}

export type BingoClaimOutcome =
  | { kind: "bingo"; draw: DrawOutcome }
  | { kind: "not_yet" }
  | { kind: "wait"; seconds: number }
  | { kind: "not_running" }
  | { kind: "already_won" };

class ClaimDecision {
  constructor(public readonly outcome: BingoClaimOutcome) {}
}

/**
 * "BINGO!" (RF-7): a cartela é a do banco, não a do celular. A partida fica travada durante a conferência,
 * então dois "BINGO!" ao mesmo tempo nunca dão dois vencedores (CA-4). O prêmio sai depois do commit (regra 18).
 */
export async function claimBingo(session: LiveSessionRow, roundId: string): Promise<BingoClaimOutcome> {
  const game = await prisma.playGame.findUniqueOrThrow({ where: { id: session.gameId }, select: { settings: true } });
  const bingoSettings = parsePlayGameSettings(game.settings).bingo;

  const decision = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM play_live_sessions WHERE id = ${session.id} FOR UPDATE`;
      const locked = await tx.playLiveSession.findUniqueOrThrow({ where: { id: session.id }, select: { status: true, drawnNumbers: true } });
      await lockPlayRound(tx, roundId);
      const round = await tx.playRound.findUniqueOrThrow({ where: { id: roundId }, select: { liveData: true } });
      const data = readLiveData(round.liveData);
      if (data.wonAt) return new ClaimDecision({ kind: "already_won" });
      if (locked.status !== "RUNNING") return new ClaimDecision({ kind: "not_running" });
      const now = Date.now();
      if (data.lastClaimAt && now - data.lastClaimAt < BINGO_CLAIM_COOLDOWN_MS) {
        return new ClaimDecision({ kind: "wait", seconds: Math.ceil((BINGO_CLAIM_COOLDOWN_MS - (now - data.lastClaimAt)) / 1000) });
      }
      const marked = bingoSettings.markMode === "manual" ? (data.marked ?? []) : null;
      const isWinner = isValidBingoCard(data.card) && hasBingo(data.card, locked.drawnNumbers, marked, bingoSettings.winRule);
      await tx.playRound.update({ where: { id: roundId }, data: { liveData: toLiveJson({ ...data, lastClaimAt: now, ...(isWinner ? { wonAt: now } : {}) }) } });
      if (!isWinner) return new ClaimDecision({ kind: "not_yet" });
      await tx.playLiveSession.update({ where: { id: session.id }, data: { status: "PAUSED" } });
      return "winner" as const;
    });

  if (decision instanceof ClaimDecision) return decision.outcome;
  const draw = await drawPrizeForRound(roundId, { onlyWinning: true, ignorePlayLimit: true });
  if (draw.kind !== "won") {
    // Sem estoque: o vencedor fica registrado, sem prêmio.
    await prisma.playRound.updateMany({ where: { id: roundId, status: "REGISTERED" }, data: { status: "PLAYED", playedAt: new Date() } });
  }
  void notifyLiveChanged(session.id);
  return { kind: "bingo", draw };
}
