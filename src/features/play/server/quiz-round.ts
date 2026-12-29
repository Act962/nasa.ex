import "server-only";
import prisma from "@/lib/prisma";
import { parsePlayGameSettings } from "../lib/play-settings";
import { rankingDisplayName, requiredCorrectAnswers, scoreQuiz, type QuizAnswer } from "../lib/quiz-scoring";
import { drawPrizeForRound, type DrawOutcome } from "./draw-prize";

// Fim do Quiz: corrige no servidor, grava a pontuação e, se acertou o mínimo, sorteia com estoque.

export type QuizOutcome = { draw: DrawOutcome; correct: number; total: number; score: number; rankPosition: number | null };

function rankingSince(period: "today" | "all"): Date | undefined {
  if (period === "all") return undefined;
  const brt = new Date(Date.now() - 3 * 60 * 60 * 1000);
  return new Date(Date.UTC(brt.getUTCFullYear(), brt.getUTCMonth(), brt.getUTCDate(), 3, 0, 0));
}

export async function finishQuizRound(roundId: string, answers: QuizAnswer[]): Promise<QuizOutcome> {
  const round = await prisma.playRound.findUniqueOrThrow({
    where: { id: roundId },
    select: { id: true, status: true, score: true, quizCorrect: true, game: { select: { id: true, settings: true } } },
  });
  const quiz = parsePlayGameSettings(round.game.settings).quiz;
  // Reenvio da mesma jogada não recalcula: vale a primeira correção (idempotente).
  let stored = { score: round.score, quizCorrect: round.quizCorrect };
  if (stored.score === null || stored.quizCorrect === null) {
    const scored = scoreQuiz(quiz, answers);
    await prisma.playRound.updateMany({ where: { id: round.id, score: null }, data: { score: scored.score, quizCorrect: scored.correct, durationMs: scored.durationMs } });
    // Dois envios ao mesmo tempo: os dois respondem com a correção que ficou gravada.
    stored = await prisma.playRound.findUniqueOrThrow({ where: { id: round.id }, select: { score: true, quizCorrect: true } });
  }
  const result = { correct: stored.quizCorrect ?? 0, total: quiz.questions.length, score: stored.score ?? 0 };

  let draw: DrawOutcome;
  if (quiz.prizeMode === "correct_wins" && result.correct >= requiredCorrectAnswers(quiz)) {
    draw = await drawPrizeForRound(round.id, { onlyWinning: true });
  } else if (quiz.prizeMode === "ranking") {
    // Ranking premia: nada sai do estoque agora; os primeiros recebem no fim do evento.
    await prisma.playRound.updateMany({ where: { id: round.id, status: "REGISTERED" }, data: { status: "PLAYED", playedAt: new Date() } });
    draw = { kind: "won", prize: { id: "quiz-ranking", name: "", imageUrl: null, color: null, isLosing: true } };
  } else {
    // Não atingiu o mínimo: a jogada conta (limite por pessoa), sem sorteio nem estoque.
    await prisma.playRound.updateMany({ where: { id: round.id, status: "REGISTERED" }, data: { status: "PLAYED", playedAt: new Date() } });
    draw = { kind: "won", prize: { id: "quiz-below-minimum", name: "", imageUrl: null, color: null, isLosing: true } };
  }

  const since = rankingSince(quiz.rankingPeriod);
  const better = await prisma.playRound.count({ where: { gameId: round.game.id, score: { gt: result.score }, ...(since ? { playedAt: { gte: since } } : {}) } });
  return { draw, correct: result.correct, total: result.total, score: result.score, rankPosition: better + 1 };
}

export async function getQuizRanking(gameId: string, limit = 10) {
  const game = await prisma.playGame.findUniqueOrThrow({ where: { id: gameId }, select: { name: true, settings: true } });
  const quiz = parsePlayGameSettings(game.settings).quiz;
  const since = rankingSince(quiz.rankingPeriod);
  const rounds = await prisma.playRound.findMany({
    where: { gameId, score: { not: null }, ...(since ? { playedAt: { gte: since } } : {}) },
    orderBy: [{ score: "desc" }, { durationMs: "asc" }, { playedAt: "asc" }],
    take: limit,
    select: { id: true, score: true, quizCorrect: true, durationMs: true, lead: { select: { name: true } } },
  });
  return {
    title: quiz.rankingTitle,
    total: quiz.questions.length,
    entries: rounds.map((entry, index) => ({
      id: entry.id,
      position: index + 1,
      name: rankingDisplayName(entry.lead?.name),
      score: entry.score ?? 0,
      correct: entry.quizCorrect ?? 0,
      seconds: Math.round((entry.durationMs ?? 0) / 1000),
    })),
  };
}
