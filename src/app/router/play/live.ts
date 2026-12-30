import z from "zod";
import prisma from "@/lib/prisma";
import { base } from "@/app/middlewares/base";
import { parsePlayGameSettings } from "@/features/play/lib/play-settings";
import { normalizeRoomCode } from "@/features/play/lib/live-room-code";
import { PlayDeviceError, resolvePlayDevice } from "@/features/play/server/play-device";
import { verifyAdminUnlock, verifyPlayerToken } from "@/features/play/server/play-secrets";
import {
  joinLiveSession,
  liveScoreboard,
  loadLiveSession,
  notifyLiveChanged,
  openLiveSession,
  openSessionOfGame,
  publicLiveState,
  readLiveData,
  wordPhaseOf,
  WORD_ANSWER_GRACE_MS,
  type LiveSessionRow,
} from "@/features/play/server/live-session";
import { claimBingo, drawBingoNumber, toggleBingoMark } from "@/features/play/server/live-bingo";
import { awardWordGameWinners, closeWordRound, confirmWordRound, drawRoundLetter, overallWordRanking, recordWordLeave, saveWordAnswers, setAnswerAnnulled, wordRoundReview } from "@/features/play/server/live-word-game";
import { checkWordAnswersWithAstro } from "@/features/play/server/word-astro-check";

// Partida ao vivo do Bingo e da Adedonha (spec 0205). Telão: aparelho vinculado + senha. Celular: token do jogador.

const deviceInput = { gameId: z.string(), deviceToken: z.string().min(20).max(200) };
type RouteErrors = { UNAUTHORIZED: (options: { message: string }) => Error; NOT_FOUND: (options: { message: string }) => Error };

async function deviceOrThrow(gameId: string, deviceToken: string, errors: RouteErrors) {
  try {
    return await resolvePlayDevice(gameId, deviceToken);
  } catch (deviceError) {
    if (deviceError instanceof PlayDeviceError) throw errors.UNAUTHORIZED({ message: "Aparelho não vinculado a este jogo." });
    throw deviceError;
  }
}

/** Visual e textos que o celular e o telão podem ver: sem o aviso ao ganhar nem o gabarito do Quiz. */
function publicSettingsOf(raw: unknown) {
  const settings = parsePlayGameSettings(raw);
  const blank = parsePlayGameSettings({});
  return { ...settings, notices: blank.notices, quiz: blank.quiz };
}

function wordCategoriesCountOf(game: { type: string; settings: unknown }): number {
  return game.type === "WORD_GAME" ? parsePlayGameSettings(game.settings).wordGame.categories.length : 0;
}

async function liveGameOf(gameId: string) {
  return prisma.playGame.findUniqueOrThrow({
    where: { id: gameId },
    select: { id: true, name: true, type: true, organizationId: true, registrationMode: true, leadTrackingId: true, settings: true, isActive: true, adminPinHash: true },
  });
}

export const getLiveTelao = base
  .route({ method: "POST", path: "/play/live/:gameId/telao", summary: "Live match big screen state", tags: ["Play"] })
  .input(z.object({ ...deviceInput, unlockToken: z.string().max(300).nullable() }))
  .handler(async ({ input, errors }) => {
    const device = await deviceOrThrow(input.gameId, input.deviceToken, errors);
    const game = await liveGameOf(input.gameId);
    const isAdmin = Boolean(input.unlockToken && verifyAdminUnlock(input.unlockToken, input.gameId, device.id));
    const session = await openSessionOfGame(input.gameId);
    const lastFinished = session ? null : await loadLiveSession({ gameId: input.gameId, status: "FINISHED", finishedAt: { gte: new Date(Date.now() - 60 * 60 * 1000) } });
    const shown = session ?? lastFinished;
    const isReviewReady = Boolean(shown && wordPhaseOf(shown) === "reviewing" && shown.roundClosedAt && Date.now() - shown.roundClosedAt.getTime() >= WORD_ANSWER_GRACE_MS);
    return {
      game: { id: game.id, name: game.name, type: game.type, isActive: game.isActive, hasAdminPin: Boolean(game.adminPinHash), settings: publicSettingsOf(game.settings) },
      session: shown ? publicLiveState(shown) : null,
      scoreboard: shown ? await liveScoreboard(shown, wordCategoriesCountOf(game)) : null,
      review: isAdmin && shown && isReviewReady ? await wordRoundReview(shown) : null,
      isReviewReady,
      isAdmin,
    };
  });

const commandSchema = z.discriminatedUnion("command", [
  z.object({ command: z.enum(["open", "start", "pause", "resume", "continue", "draw_number", "draw_letter", "close_round", "confirm_round", "finish"]) }),
  z.object({ command: z.literal("annul"), playerRoundId: z.string(), categoryIndex: z.number().int().min(0).max(7), isAnnulled: z.boolean() }),
]);

export const runLiveCommand = base
  .route({ method: "POST", path: "/play/live/:gameId/command", summary: "Live match admin command", tags: ["Play"] })
  .input(z.object({ ...deviceInput, unlockToken: z.string().max(300), action: commandSchema }))
  .handler(async ({ input, errors }) => {
    const device = await deviceOrThrow(input.gameId, input.deviceToken, errors);
    if (!verifyAdminUnlock(input.unlockToken, input.gameId, device.id)) throw errors.UNAUTHORIZED({ message: "Senha expirada. Digite de novo." });
    const game = await liveGameOf(input.gameId);
    const { action } = input;

    if (action.command === "open") {
      if (!game.isActive) return { kind: "inactive" as const };
      const session = await openLiveSession(game);
      return { kind: "ok" as const, code: session.code };
    }

    const session = await openSessionOfGame(input.gameId);
    if (!session) return { kind: "no_session" as const };
    const changeStatus = async (from: LiveSessionRow["status"][], to: LiveSessionRow["status"], extra: { startedAt?: Date; finishedAt?: Date } = {}) => {
      const changed = await prisma.playLiveSession.updateMany({ where: { id: session.id, status: { in: from } }, data: { status: to, ...extra } });
      if (changed.count > 0) void notifyLiveChanged(session.id);
      return { kind: changed.count > 0 ? ("ok" as const) : ("ignored" as const) };
    };

    switch (action.command) {
      case "start":
        return changeStatus(["LOBBY"], "RUNNING", { startedAt: new Date() });
      case "pause":
        return changeStatus(["RUNNING"], "PAUSED");
      case "resume":
      case "continue":
        return changeStatus(["PAUSED"], "RUNNING");
      case "finish": {
        const finished = await changeStatus(["LOBBY", "RUNNING", "PAUSED"], "FINISHED", { finishedAt: new Date() });
        // Adedonha encerrada antes da última rodada: os primeiros do ranking levam o prêmio mesmo assim.
        if (finished.kind === "ok" && game.type === "WORD_GAME" && session.roundNumber > 0) {
          await awardWordGameWinners(session.id, parsePlayGameSettings(game.settings).wordGame.winners);
          void notifyLiveChanged(session.id);
        }
        return finished;
      }
      case "draw_number":
        if (game.type !== "BINGO") return { kind: "ignored" as const };
        return drawBingoNumber(session.id);
      case "draw_letter":
        if (game.type !== "WORD_GAME") return { kind: "ignored" as const };
        return drawRoundLetter(session);
      case "close_round":
        return { kind: (await closeWordRound(session.id)) ? ("ok" as const) : ("ignored" as const) };
      case "confirm_round":
        return confirmWordRound(session);
      case "annul":
        return { kind: (await setAnswerAnnulled(session, action.playerRoundId, action.categoryIndex, action.isAnnulled)) ? ("ok" as const) : ("ignored" as const) };
    }
  });

export const getLiveRoom = base
  .route({ method: "GET", path: "/play/live/room/:code", summary: "Live room by code", tags: ["Play"] })
  .input(z.object({ code: z.string().max(12) }))
  .handler(async ({ input, errors }) => {
    const session = await loadLiveSession({ code: normalizeRoomCode(input.code), status: { not: "FINISHED" } });
    if (!session) throw errors.NOT_FOUND({ message: "Sala não encontrada ou partida encerrada." });
    const game = await liveGameOf(session.gameId);
    const settings = publicSettingsOf(game.settings);
    const allowLateJoin = game.type === "BINGO" ? settings.bingo.allowLateJoin : settings.wordGame.allowLateJoin;
    return {
      sessionId: session.id,
      status: session.status,
      canJoin: game.isActive && (session.status === "LOBBY" || allowLateJoin),
      game: {
        name: game.name,
        type: game.type,
        // Bingo e Adedonha usam o cadastro rápido; sem funil configurado, pedem só o nome.
        asksPhone: game.registrationMode === "QUICK" && Boolean(game.leadTrackingId),
        settings,
      },
    };
  });

export const joinLiveRoom = base
  .route({ method: "POST", path: "/play/live/room/:code/join", summary: "Join a live room", tags: ["Play"] })
  .input(
    z.object({
      code: z.string().max(12),
      clientRoundId: z.string().min(8).max(80),
      name: z.string().trim().min(2).max(80),
      phone: z.string().trim().max(20).nullable(),
      email: z.string().trim().email().max(160).nullable(),
      acceptsPrivacy: z.boolean(),
      acceptsContact: z.boolean(),
    }),
  )
  .handler(async ({ input, errors }) => {
    const session = await loadLiveSession({ code: normalizeRoomCode(input.code), status: { not: "FINISHED" } });
    if (!session) throw errors.NOT_FOUND({ message: "Sala não encontrada ou partida encerrada." });
    const outcome = await joinLiveSession(session, input);
    return { ...outcome, sessionId: session.id };
  });

const playerInput = { sessionId: z.string(), roundId: z.string(), playerToken: z.string().min(20).max(120) };

async function playerSessionOrThrow(input: { sessionId: string; roundId: string; playerToken: string }, errors: RouteErrors) {
  if (!verifyPlayerToken(input.playerToken, input.roundId)) throw errors.UNAUTHORIZED({ message: "Entre na sala de novo." });
  const session = await loadLiveSession({ id: input.sessionId });
  const round = session ? await prisma.playRound.findFirst({ where: { id: input.roundId, liveSessionId: session.id }, select: { id: true } }) : null;
  if (!session || !round) throw errors.NOT_FOUND({ message: "Partida não encontrada." });
  return session;
}

export const getLivePlayer = base
  .route({ method: "POST", path: "/play/live/player", summary: "Live match state for a player", tags: ["Play"] })
  .input(z.object(playerInput))
  .handler(async ({ input, errors }) => {
    const session = await playerSessionOrThrow(input, errors);
    const game = await liveGameOf(session.gameId);
    const round = await prisma.playRound.findUniqueOrThrow({ where: { id: input.roundId }, select: { liveData: true, score: true, durationMs: true, prize: { select: { name: true, isLosing: true } } } });
    const data = readLiveData(round.liveData);
    const scoreboard = await liveScoreboard(session, wordCategoriesCountOf(game));
    const roundKey = String(session.roundNumber);
    const lastConfirmed = data.wordRounds?.[String(session.currentLetter ? session.roundNumber - 1 : session.roundNumber)];
    const myScore = round.score ?? 0;
    const ahead =
      game.type === "WORD_GAME"
        ? await prisma.playRound.count({
            where: { liveSessionId: session.id, OR: [{ score: { gt: myScore } }, { score: myScore, durationMs: { lt: round.durationMs ?? 0 } }] },
          })
        : null;
    return {
      game: { name: game.name, type: game.type, settings: publicSettingsOf(game.settings) },
      session: publicLiveState(session),
      scoreboard: { playerCount: scoreboard.playerCount, ranking: scoreboard.ranking, winners: scoreboard.winners, answeredPercent: scoreboard.answeredPercent },
      me: {
        name: data.name,
        card: data.card ?? null,
        marked: data.marked ?? [],
        hasWon: Boolean(data.wonAt),
        prizeName: round.prize && !round.prize.isLosing ? round.prize.name : null,
        score: round.score ?? 0,
        position: ahead === null ? null : ahead + 1,
        answers: data.wordRounds?.[roundKey]?.answers ?? [],
        lastRoundPoints: lastConfirmed?.points ?? null,
      },
    };
  });

const playerActionSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("mark"), number: z.number().int().min(1).max(75) }),
  z.object({ type: z.literal("bingo") }),
  z.object({ type: z.literal("answers"), answers: z.array(z.string().max(60)).max(8), stop: z.boolean() }),
  z.object({ type: z.literal("leave"), seconds: z.number().min(0).max(3600) }),
]);

export const runLivePlayerAction = base
  .route({ method: "POST", path: "/play/live/player/action", summary: "Live match player action", tags: ["Play"] })
  .input(z.object({ ...playerInput, action: playerActionSchema }))
  .handler(async ({ input, errors }) => {
    const session = await playerSessionOrThrow(input, errors);
    const { action } = input;
    if (action.type === "mark") return { kind: "marked" as const, ...(await toggleBingoMark(input.roundId, action.number)) };
    if (action.type === "bingo") return claimBingo(session, input.roundId);
    if (action.type === "leave") return { kind: (await recordWordLeave(session, input.roundId, action.seconds)) ? ("recorded" as const) : ("ignored" as const) };
    return saveWordAnswers(session, input.roundId, action.answers, action.stop);
  });

/** Ranking geral do jogo, somando todas as partidas (só Adedonha). Nome abreviado, sem telefone. */
export const getLiveOverallRanking = base
  .route({ method: "POST", path: "/play/live/overall-ranking", summary: "Overall ranking of a live game", tags: ["Play"] })
  .input(z.object({ sessionId: z.string().max(40) }))
  .handler(async ({ input, errors }) => {
    const session = await prisma.playLiveSession.findUnique({ where: { id: input.sessionId }, select: { gameId: true, game: { select: { type: true } } } });
    if (!session) throw errors.NOT_FOUND({ message: "Partida não encontrada." });
    if (session.game.type !== "WORD_GAME") return { ranking: [] };
    return { ranking: await overallWordRanking(session.gameId) };
  });

/** "Conferir com o Astro" na revisão (só o responsável, com a senha): opina sobre as respostas de uma categoria. */
export const checkWordAnswers = base
  .route({ method: "POST", path: "/play/live/:gameId/check-answers", summary: "Check word game answers with Astro", tags: ["Play"] })
  .input(z.object({ ...deviceInput, unlockToken: z.string().max(300), categoryIndex: z.number().int().min(0).max(7) }))
  .handler(async ({ input, errors }) => {
    const device = await deviceOrThrow(input.gameId, input.deviceToken, errors);
    if (!verifyAdminUnlock(input.unlockToken, input.gameId, device.id)) throw errors.UNAUTHORIZED({ message: "Senha expirada. Digite de novo." });
    const game = await liveGameOf(input.gameId);
    if (game.type !== "WORD_GAME") return { kind: "not_reviewing" as const };
    const session = await openSessionOfGame(input.gameId);
    if (!session || wordPhaseOf(session) !== "reviewing" || !session.currentLetter) return { kind: "not_reviewing" as const };
    const review = await wordRoundReview(session);
    const category = review.categories[input.categoryIndex];
    if (!category) return { kind: "not_reviewing" as const };
    return checkWordAnswersWithAstro({ organizationId: game.organizationId, letter: session.currentLetter, category: category.category, answers: category.answers.map((answer) => answer.answer) });
  });
