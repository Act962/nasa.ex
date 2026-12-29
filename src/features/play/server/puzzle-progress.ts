import "server-only";
import prisma from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";
import { parsePlayGameSettings, puzzlePieceCount } from "../lib/play-settings";
import { decodePuzzleProgress, puzzleMinimumMs, PUZZLE_TOTEM_MAX_PIECES } from "../lib/puzzle-cut";
import { isValidGameProgress, RESUMABLE_GAME_TYPES } from "../lib/game-progress";

// Andamento salvo (specs 0209 e 0210): salvar e retomar qualquer jogo com andamento; conferir o fim do quebra-cabeça antes do sorteio.

export const PUZZLE_PROGRESS_MAX_CHARS = 200_000;
const MIN_SAVE_INTERVAL_MS = 2000;

export class PuzzleProgressError extends Error {
  constructor(public readonly reason: "too_large" | "invalid" | "too_soon" | "closed" | "incomplete") {
    super(reason);
  }
}

/** Grava o andamento no formato do tipo da jogada; recusa grande, malformado ou rápido demais. Jogada já jogada não muda mais. */
export async function saveRoundProgress(roundId: string, encoded: string) {
  if (encoded.length > PUZZLE_PROGRESS_MAX_CHARS) throw new PuzzleProgressError("too_large");
  const round = await prisma.playRound.findUnique({ where: { id: roundId }, select: { status: true, puzzleSavedAt: true, game: { select: { type: true } } } });
  if (!round || round.status !== "REGISTERED" || !RESUMABLE_GAME_TYPES.has(round.game.type)) throw new PuzzleProgressError("closed");
  if (!isValidGameProgress(round.game.type, encoded)) throw new PuzzleProgressError("invalid");
  // O salvamento final do quebra-cabeça sempre entra: é ele que libera o sorteio.
  const puzzle = round.game.type === "PUZZLE" ? decodePuzzleProgress(encoded) : null;
  const isComplete = puzzle ? puzzle.pieces.every((piece) => piece.fixed) : false;
  if (!isComplete && round.puzzleSavedAt && Date.now() - round.puzzleSavedAt.getTime() < MIN_SAVE_INTERVAL_MS) throw new PuzzleProgressError("too_soon");
  await prisma.playRound.update({
    where: { id: roundId },
    data: { puzzleProgress: JSON.parse(encoded) as Prisma.InputJsonValue, puzzleSavedAt: new Date() },
  });
  return { savedAt: new Date() };
}

/**
 * Só sorteia quebra-cabeça terminado (CA-5): todas as peças fixas, grade do tamanho configurado
 * e tempo possível desde o cadastro. Impede pular para o prêmio chamando o sistema de fora.
 */
export async function assertPuzzleCompleted(roundId: string, channel: "TOTEM" | "ONLINE") {
  const round = await prisma.playRound.findUnique({
    where: { id: roundId },
    select: { createdAt: true, puzzleProgress: true, game: { select: { type: true, settings: true } } },
  });
  if (!round || round.game.type !== "PUZZLE") return;
  const progress = decodePuzzleProgress(round.puzzleProgress);
  if (!progress) throw new PuzzleProgressError("incomplete");
  const configured = puzzlePieceCount(parsePlayGameSettings(round.game.settings));
  const expected = channel === "TOTEM" ? Math.min(configured, PUZZLE_TOTEM_MAX_PIECES) : configured;
  const total = progress.cols * progress.rows;
  const isComplete = progress.pieces.every((piece) => piece.fixed);
  const isRightSize = total >= Math.floor(expected * 0.8);
  const isPossibleTime = Date.now() - round.createdAt.getTime() >= puzzleMinimumMs(total);
  if (!isComplete || !isRightSize || !isPossibleTime) throw new PuzzleProgressError("incomplete");
}
