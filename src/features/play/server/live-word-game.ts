import "server-only";
import prisma from "@/lib/prisma";
import { parsePlayGameSettings, WORD_GAME_LEAVE_TOLERANCE_SECONDS } from "../lib/play-settings";
import { drawWordGameLetter, scoreWordGameRound } from "../lib/word-game-scoring";
import { rankingDisplayName } from "../lib/quiz-scoring";
import { drawPrizeForRound } from "./draw-prize";
import { lockPlayRound, notifyLiveChanged, readLiveData, toLiveJson, WORD_ANSWER_GRACE_MS, wordPhaseOf, type LiveSessionRow } from "./live-session";

// Adedonha ao vivo (spec 0205, RF-8 a RF-10): letra, cronômetro, "Stop!", pontos no servidor e ranking.

async function wordSettingsOf(gameId: string) {
  const game = await prisma.playGame.findUniqueOrThrow({ where: { id: gameId }, select: { settings: true } });
  return parsePlayGameSettings(game.settings).wordGame;
}

export type LetterOutcome = { kind: "drawn"; letter: string } | { kind: "not_running" } | { kind: "round_open" } | { kind: "no_rounds_left" };

export async function drawRoundLetter(session: LiveSessionRow): Promise<LetterOutcome> {
  const settings = await wordSettingsOf(session.gameId);
  const outcome = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM play_live_sessions WHERE id = ${session.id} FOR UPDATE`;
    const locked = await tx.playLiveSession.findUniqueOrThrow({ where: { id: session.id }, select: { status: true, currentLetter: true, usedLetters: true, roundNumber: true } });
    if (locked.status !== "RUNNING") return { kind: "not_running" as const };
    if (locked.currentLetter) return { kind: "round_open" as const };
    if (locked.roundNumber >= settings.rounds) return { kind: "no_rounds_left" as const };
    const letter = drawWordGameLetter(locked.usedLetters, settings.includeHardLetters);
    const now = new Date();
    await tx.playLiveSession.update({
      where: { id: session.id },
      data: {
        currentLetter: letter,
        usedLetters: { push: letter },
        roundNumber: locked.roundNumber + 1,
        roundStartedAt: now,
        roundEndsAt: new Date(now.getTime() + settings.roundSeconds * 1000),
        roundClosedAt: null,
      },
    });
    return { kind: "drawn" as const, letter };
  });
  if (outcome.kind === "drawn") void notifyLiveChanged(session.id);
  return outcome;
}

/** Fecha a rodada para todos (Stop! de um jogador ou do admin). Só a primeira chamada vale. */
export async function closeWordRound(sessionId: string): Promise<boolean> {
  const closed = await prisma.playLiveSession.updateMany({ where: { id: sessionId, currentLetter: { not: null }, roundClosedAt: null }, data: { roundClosedAt: new Date() } });
  if (closed.count > 0) void notifyLiveChanged(sessionId);
  return closed.count > 0;
}

function canStillAnswer(session: LiveSessionRow): boolean {
  if (!session.currentLetter) return false;
  if (!session.roundClosedAt) return true;
  return Date.now() - session.roundClosedAt.getTime() <= WORD_ANSWER_GRACE_MS;
}

export type SaveAnswersOutcome = { kind: "saved" } | { kind: "closed" } | { kind: "stopped" } | { kind: "incomplete" };

/** Respostas da rodada: o celular manda enquanto digita e no "Stop!". `stop` só vale com tudo preenchido. */
export async function saveWordAnswers(session: LiveSessionRow, roundId: string, answers: string[], stop: boolean): Promise<SaveAnswersOutcome> {
  if (!canStillAnswer(session)) return { kind: "closed" };
  const settings = await wordSettingsOf(session.gameId);
  const cleanAnswers = settings.categories.map((_category, index) => (answers[index] ?? "").trim().slice(0, 40));
  const roundKey = String(session.roundNumber);
  const isSaved = await prisma.$transaction(async (tx) => {
    await lockPlayRound(tx, roundId);
    const round = await tx.playRound.findUniqueOrThrow({ where: { id: roundId }, select: { liveData: true } });
    const data = readLiveData(round.liveData);
    const previous = data.wordRounds?.[roundKey];
    if (previous?.points) return false;
    const entry = { answers: cleanAnswers, annulled: previous?.annulled ?? [], savedAt: Date.now(), ...(previous?.leaves ? { leaves: previous.leaves } : {}) };
    await tx.playRound.update({ where: { id: roundId }, data: { liveData: toLiveJson({ ...data, wordRounds: { ...(data.wordRounds ?? {}), [roundKey]: entry } }) } });
    return true;
  });
  if (!isSaved) return { kind: "closed" };
  if (!stop) return { kind: "saved" };
  if (cleanAnswers.some((answer) => !answer)) return { kind: "incomplete" };
  await closeWordRound(session.id);
  return { kind: "stopped" };
}

/**
 * O celular avisa que o jogador saiu da tela durante a rodada (trocou de app ou de aba). Guarda quantas vezes e
 * por quanto tempo; quem decide o que fazer é a regra do jogo (só avisar ou zerar) e o responsável na conferência.
 */
export async function recordWordLeave(session: LiveSessionRow, roundId: string, seconds: number): Promise<boolean> {
  if (!canStillAnswer(session) || seconds < WORD_GAME_LEAVE_TOLERANCE_SECONDS) return false;
  const settings = await wordSettingsOf(session.gameId);
  const countedSeconds = Math.min(Math.round(seconds), settings.roundSeconds);
  const roundKey = String(session.roundNumber);
  return prisma.$transaction(async (tx) => {
    await lockPlayRound(tx, roundId);
    const round = await tx.playRound.findUniqueOrThrow({ where: { id: roundId }, select: { liveData: true } });
    const data = readLiveData(round.liveData);
    const entry = data.wordRounds?.[roundKey] ?? { answers: [], annulled: [], savedAt: 0 };
    if (entry.points) return false;
    const leaves = { count: (entry.leaves?.count ?? 0) + 1, seconds: Math.min((entry.leaves?.seconds ?? 0) + countedSeconds, settings.roundSeconds) };
    await tx.playRound.update({ where: { id: roundId }, data: { liveData: toLiveJson({ ...data, wordRounds: { ...(data.wordRounds ?? {}), [roundKey]: { ...entry, leaves } } }) } });
    return true;
  });
}

/** Juiz humano (RF-9): o admin anula ou devolve uma resposta antes de confirmar a rodada. */
export async function setAnswerAnnulled(session: LiveSessionRow, playerRoundId: string, categoryIndex: number, isAnnulled: boolean): Promise<boolean> {
  if (wordPhaseOf(session) !== "reviewing") return false;
  const roundKey = String(session.roundNumber);
  const isChanged = await prisma.$transaction(async (tx) => {
    await lockPlayRound(tx, playerRoundId);
    const round = await tx.playRound.findFirst({ where: { id: playerRoundId, liveSessionId: session.id }, select: { id: true, liveData: true } });
    if (!round) return false;
    const data = readLiveData(round.liveData);
    const entry = data.wordRounds?.[roundKey] ?? { answers: [], annulled: [], savedAt: 0 };
    const annulled = new Set(entry.annulled);
    if (isAnnulled) annulled.add(categoryIndex);
    else annulled.delete(categoryIndex);
    await tx.playRound.update({
      where: { id: round.id },
      data: { liveData: toLiveJson({ ...data, wordRounds: { ...(data.wordRounds ?? {}), [roundKey]: { ...entry, annulled: [...annulled] } } }) },
    });
    return true;
  });
  if (!isChanged) return false;
  void notifyLiveChanged(session.id);
  return true;
}

/** Respostas da rodada agrupadas por categoria, só para o admin no telão. */
export async function wordRoundReview(session: LiveSessionRow) {
  const settings = await wordSettingsOf(session.gameId);
  const players = await prisma.playRound.findMany({ where: { liveSessionId: session.id }, orderBy: { createdAt: "asc" }, take: 500, select: { id: true, liveData: true } });
  const roundKey = String(session.roundNumber);
  return {
    letter: session.currentLetter,
    categories: settings.categories.map((category, categoryIndex) => ({
      category,
      answers: players.map((player) => {
        const data = readLiveData(player.liveData);
        const entry = data.wordRounds?.[roundKey];
        return { playerRoundId: player.id, name: data.name, answer: entry?.answers[categoryIndex] ?? "", isAnnulled: entry?.annulled.includes(categoryIndex) ?? false, leaves: entry?.leaves ?? null };
      }),
    })),
  };
}

export type ConfirmOutcome = { kind: "confirmed"; isFinished: boolean } | { kind: "not_reviewing" } | { kind: "too_soon" };

/**
 * Confirma os pontos da rodada (10/5/0) e soma no ranking. A partida fica travada: confirmar duas vezes não soma
 * duas vezes. Na última rodada, encerra e sorteia o prêmio dos primeiros (RF-10), depois do commit.
 */
export async function confirmWordRound(session: LiveSessionRow): Promise<ConfirmOutcome> {
  const settings = await wordSettingsOf(session.gameId);
  const result = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM play_live_sessions WHERE id = ${session.id} FOR UPDATE`;
    const locked = await tx.playLiveSession.findUniqueOrThrow({ where: { id: session.id }, select: { currentLetter: true, roundClosedAt: true, roundNumber: true, roundStartedAt: true } });
    if (!locked.currentLetter || !locked.roundClosedAt) return null;
    // Espera os celulares mandarem o que tinham: nenhuma resposta chega depois dos pontos.
    if (Date.now() - locked.roundClosedAt.getTime() < WORD_ANSWER_GRACE_MS) return "too_soon" as const;
    const roundKey = String(locked.roundNumber);
    await tx.$queryRaw`SELECT id FROM play_rounds WHERE live_session_id = ${session.id} ORDER BY id FOR UPDATE`;
    const players = await tx.playRound.findMany({ where: { liveSessionId: session.id }, select: { id: true, liveData: true, score: true, durationMs: true } });
    const scored = scoreWordGameRound(
      locked.currentLetter,
      settings.categories.length,
      players.map((player) => {
        const entry = readLiveData(player.liveData).wordRounds?.[roundKey];
        // Regra "zerar a rodada": quem saiu da tela tem todas as respostas da rodada anuladas.
        const isZeroed = settings.leavePolicy === "zero" && (entry?.leaves?.count ?? 0) > 0;
        return { playerId: player.id, answers: entry?.answers ?? [], annulled: isZeroed ? settings.categories.map((_category, index) => index) : (entry?.annulled ?? []) };
      }),
    );
    const startedAt = locked.roundStartedAt?.getTime() ?? Date.now();
    for (const player of players) {
      const data = readLiveData(player.liveData);
      const entry = data.wordRounds?.[roundKey];
      const roundScore = scored.find((score) => score.playerId === player.id);
      if (!roundScore || entry?.points) continue;
      const answeredMs = entry?.savedAt ? Math.max(0, entry.savedAt - startedAt) : settings.roundSeconds * 1000;
      await tx.playRound.update({
        where: { id: player.id },
        data: {
          score: (player.score ?? 0) + roundScore.total,
          durationMs: (player.durationMs ?? 0) + answeredMs,
          liveData: toLiveJson({ ...data, wordRounds: { ...(data.wordRounds ?? {}), [roundKey]: { ...(entry ?? { answers: [], annulled: [], savedAt: 0 }), points: roundScore.points } } }),
        },
      });
    }
    const isFinished = locked.roundNumber >= settings.rounds;
    await tx.playLiveSession.update({
      where: { id: session.id },
      data: { currentLetter: null, roundClosedAt: null, roundEndsAt: null, ...(isFinished ? { status: "FINISHED", finishedAt: new Date() } : {}) },
    });
    return { isFinished };
  });
  if (!result) return { kind: "not_reviewing" };
  if (result === "too_soon") return { kind: "too_soon" };
  if (result.isFinished) await awardWordGameWinners(session.id, settings.winners);
  void notifyLiveChanged(session.id);
  return { kind: "confirmed", isFinished: result.isFinished };
}

/** Os N primeiros (pontos, depois menos tempo somado) levam um prêmio do estoque. */
export async function awardWordGameWinners(sessionId: string, winnersCount: number): Promise<void> {
  const top = await prisma.playRound.findMany({
    where: { liveSessionId: sessionId, score: { gt: 0 } },
    orderBy: [{ score: "desc" }, { durationMs: "asc" }, { createdAt: "asc" }],
    take: winnersCount,
    select: { id: true },
  });
  for (const [index, winner] of top.entries()) {
    const isNewWinner = await prisma.$transaction(async (tx) => {
      await lockPlayRound(tx, winner.id);
      const round = await tx.playRound.findUniqueOrThrow({ where: { id: winner.id }, select: { liveData: true } });
      const data = readLiveData(round.liveData);
      if (data.wonAt) return false;
      await tx.playRound.update({ where: { id: winner.id }, data: { liveData: toLiveJson({ ...data, wonAt: Date.now() + index }) } });
      return true;
    });
    if (!isNewWinner) continue;
    const draw = await drawPrizeForRound(winner.id, { onlyWinning: true, ignorePlayLimit: true });
    if (draw.kind !== "won") await prisma.playRound.updateMany({ where: { id: winner.id, status: "REGISTERED" }, data: { status: "PLAYED", playedAt: new Date() } });
  }
}

const OVERALL_RANKING_SIZE = 10;
const NO_PHONE_ROUNDS_LIMIT = 2000;

/** Sem telefone não há como saber quem é quem: junta pelo nome completo digitado (sem acento e caixa). */
function sumByName(rounds: { name: string; score: number }[]) {
  const totals = new Map<string, { name: string; score: number; matches: number }>();
  for (const round of rounds) {
    const key = round.name.trim().replace(/\s+/g, " ").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR");
    if (!key) continue;
    const current = totals.get(key) ?? { name: round.name, score: 0, matches: 0 };
    totals.set(key, { ...current, score: current.score + round.score, matches: current.matches + 1 });
  }
  return [...totals.values()];
}

/**
 * Ranking geral do jogo (todas as partidas da empresa): soma os pontos de cada pessoa pelo telefone
 * (o mesmo telefone em partidas diferentes é a mesma pessoa). Sem telefone, junta pelo nome completo.
 * Nome abreviado e nunca telefone (LGPD), como no ranking da partida.
 */
export async function overallWordRanking(gameId: string) {
  const [byPhone, withoutPhone] = await Promise.all([
    prisma.playRound.groupBy({
      by: ["phoneHash"],
      where: { gameId, liveSessionId: { not: null }, phoneHash: { not: null }, score: { gt: 0 } },
      _sum: { score: true },
      _count: { _all: true },
      orderBy: { _sum: { score: "desc" } },
      take: OVERALL_RANKING_SIZE,
    }),
    prisma.playRound.findMany({
      where: { gameId, liveSessionId: { not: null }, phoneHash: null, score: { gt: 0 } },
      orderBy: { createdAt: "desc" },
      take: NO_PHONE_ROUNDS_LIMIT,
      select: { score: true, liveData: true },
    }),
  ]);
  const phoneHashes = byPhone.map((group) => group.phoneHash).filter((hash): hash is string => Boolean(hash));
  const latestNames = phoneHashes.length
    ? await prisma.playRound.findMany({
        where: { gameId, phoneHash: { in: phoneHashes } },
        orderBy: { createdAt: "desc" },
        distinct: ["phoneHash"],
        select: { phoneHash: true, liveData: true },
      })
    : [];
  const nameByPhone = new Map(latestNames.map((round) => [round.phoneHash, readLiveData(round.liveData).name]));
  const entries = [
    ...byPhone.map((group) => ({ name: nameByPhone.get(group.phoneHash) ?? "", score: group._sum.score ?? 0, matches: group._count._all })),
    ...sumByName(withoutPhone.map((round) => ({ name: readLiveData(round.liveData).name, score: round.score ?? 0 }))),
  ]
    .sort((left, right) => right.score - left.score)
    .slice(0, OVERALL_RANKING_SIZE);
  return entries.map((entry, index) => ({ position: index + 1, name: rankingDisplayName(entry.name), score: entry.score, matches: entry.matches }));
}
