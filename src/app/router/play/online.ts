import z from "zod";
import prisma from "@/lib/prisma";
import { base } from "@/app/middlewares/base";
import { trackingParamsSchema } from "@/lib/tracking/tracking-params";
import { isDirectDrawGame, parsePlayGameSettings, toDeviceSafeSettings } from "@/features/play/lib/play-settings";
import { registerPlayer } from "@/features/play/server/register-player";
import { drawPrizeForRound, hasReachedPlayLimit } from "@/features/play/server/draw-prize";
import { assertPuzzleCompleted, PUZZLE_PROGRESS_MAX_CHARS, PuzzleProgressError, saveRoundProgress } from "@/features/play/server/puzzle-progress";
import { finishQuizRound } from "@/features/play/server/quiz-round";
import { sha256 } from "@/features/play/server/play-secrets";
import {
  OnlinePlayError,
  assertPhoneConfirmed,
  hasReachedIpLimit,
  loadOpenOnlineGame,
  newOnlineAccessToken,
  onlineIpHash,
  resolveOnlineRound,
  sendOnlinePhoneCode,
  verifyOnlinePhoneCode,
} from "@/features/play/server/play-online";

// Modo online (spec 0207): link aberto para o público jogar no celular. Sem aparelho vinculado;
// cada jogada tem um segredo que só o navegador que se cadastrou conhece.

const ONLINE_MESSAGES: Record<OnlinePlayError["reason"], string> = {
  unavailable: "Este jogo não está disponível.",
  not_found: "Jogada não encontrada. Faça o cadastro de novo.",
  // Mesma mensagem para "já jogou" e "limite": não revela quem jogou (RS-5).
  limit: "Você já participou ou o limite de jogadas foi atingido. Tente mais tarde.",
  code_required: "Confirme o código enviado no seu WhatsApp para jogar.",
  code_invalid: "Código errado ou vencido.",
  code_locked: "Muitas tentativas. Faça o cadastro de novo mais tarde.",
  code_unavailable: "Não foi possível enviar o código agora. Tente mais tarde.",
  code_wait: "Aguarde alguns segundos para pedir outro código.",
};

type OnlineFailure = { kind: "error"; reason: OnlinePlayError["reason"]; message: string };

function toFailure(onlineError: unknown): OnlineFailure {
  if (onlineError instanceof PuzzleProgressError) return { kind: "error", reason: "not_found", message: "Termine o quebra-cabeça para ver o prêmio." };
  if (onlineError instanceof OnlinePlayError) return { kind: "error", reason: onlineError.reason, message: ONLINE_MESSAGES[onlineError.reason] };
  throw onlineError;
}

const roundInput = { gameId: z.string().max(40), roundId: z.string().max(40), accessToken: z.string().min(20).max(80) };

export const getOnlineGame = base
  .route({ method: "GET", path: "/play/online/:gameId", summary: "Public online game", tags: ["Play"] })
  .input(z.object({ gameId: z.string().max(40) }))
  .handler(async ({ input }) => {
    try {
      const { game, online } = await loadOpenOnlineGame(input.gameId);
      const details = await prisma.playGame.findUniqueOrThrow({
        where: { id: game.id },
        select: {
          name: true,
          form: { select: { published: true } },
          prizes: { where: { isActive: true }, orderBy: { order: "asc" }, select: { id: true, name: true, imageUrl: true, color: true, isLosing: true, stockLeft: true } },
        },
      });
      const isSoldOut = !details.prizes.some((prize) => !prize.isLosing && (prize.stockLeft === null || prize.stockLeft > 0));
      const isRegistrationAvailable =
        game.registrationMode === "QUICK" ? Boolean(game.leadTrackingId) : game.registrationMode === "FORM" ? Boolean(game.formId && details.form?.published) : true;
      return {
        kind: "open" as const,
        game: {
          id: game.id,
          name: details.name,
          type: game.type,
          registrationMode: game.registrationMode,
          formId: game.registrationMode === "FORM" ? game.formId : null,
          isFormAvailable: isRegistrationAvailable,
          settings: toDeviceSafeSettings(parsePlayGameSettings(game.settings)),
          // Só o visual dos prêmios: chance e estoque ficam no servidor (CA-10).
          prizes: details.prizes.map(({ stockLeft: _stockLeft, ...prize }) => prize),
          isSoldOut,
        },
        requiresPhoneCode: online.requirePhoneCode,
        endsAt: online.endsAt,
      };
    } catch (onlineError) {
      return toFailure(onlineError);
    }
  });

export const startOnlineRound = base
  .route({ method: "POST", path: "/play/online/:gameId/start", summary: "Register an online player", tags: ["Play"] })
  .input(
    z.object({
      gameId: z.string().max(40),
      clientRoundId: z.string().min(8).max(80),
      response: z.string().max(200_000).nullable(),
      quick: z
        .object({
          name: z.string().trim().min(2).max(80),
          phone: z.string().trim().min(10).max(20),
          email: z.string().trim().email().max(160).nullable(),
          acceptsPrivacy: z.boolean(),
          acceptsContact: z.boolean(),
        })
        .nullable()
        .optional(),
      tracking: trackingParamsSchema.optional(),
    }),
  )
  .handler(async ({ input, context, errors }) => {
    try {
      const { game, online } = await loadOpenOnlineGame(input.gameId);
      // Sem cadastro não há telefone para limitar: o link aberto exige cadastro.
      if (game.registrationMode === "NONE") throw new OnlinePlayError("unavailable");
      if (game.registrationMode === "QUICK" && parsePlayGameSettings(game.settings).registration.emailField === "required" && !input.quick?.email) {
        throw errors.BAD_REQUEST({ message: "Informe o e-mail." });
      }
      const ipHash = onlineIpHash(context.headers);
      if (await hasReachedIpLimit(game.id, ipHash, online.ipHourlyLimit)) throw new OnlinePlayError("limit");
      const accessToken = newOnlineAccessToken();
      const registered = await registerPlayer({
        headers: context.headers,
        game,
        deviceId: null,
        online: { accessTokenHash: sha256(accessToken), ipHash, requirePhoneCode: online.requirePhoneCode },
        clientRoundId: input.clientRoundId,
        responseJson: input.response,
        quick: input.quick ?? null,
        tracking: input.tracking,
      });
      if (registered.kind === "already_played") throw new OnlinePlayError("limit");
      if (registered.kind !== "registered") return registered;
      return {
        kind: "registered" as const,
        roundId: registered.roundId,
        accessToken,
        playerName: registered.playerName,
        requiresPhoneCode: online.requirePhoneCode,
        puzzleProgress: registered.puzzleProgress ?? null,
        hasResult: registered.hasResult ?? false,
      };
    } catch (onlineError) {
      return toFailure(onlineError);
    }
  });

export const sendOnlineCode = base
  .route({ method: "POST", path: "/play/online/:gameId/code", summary: "Send the WhatsApp confirmation code", tags: ["Play"] })
  .input(z.object(roundInput))
  .handler(async ({ input }) => {
    try {
      const sent = await sendOnlinePhoneCode(input);
      return { kind: "sent" as const, expiresAt: sent.expiresAt, isAlreadyVerified: sent.isAlreadyVerified };
    } catch (onlineError) {
      return toFailure(onlineError);
    }
  });

export const verifyOnlineCode = base
  .route({ method: "POST", path: "/play/online/:gameId/verify", summary: "Check the WhatsApp confirmation code", tags: ["Play"] })
  .input(z.object({ ...roundInput, code: z.string().trim().regex(/^\d{6}$/) }))
  .handler(async ({ input }) => {
    try {
      await verifyOnlinePhoneCode(input);
      return { kind: "verified" as const };
    } catch (onlineError) {
      return toFailure(onlineError);
    }
  });

export const drawOnlinePrize = base
  .route({ method: "POST", path: "/play/online/:gameId/draw", summary: "Draw a prize online", tags: ["Play"] })
  .input(z.object(roundInput))
  .handler(async ({ input }) => {
    try {
      const { game, online } = await loadOpenOnlineGame(input.gameId);
      if (!isDirectDrawGame(game.type)) throw new OnlinePlayError("not_found");
      const round = await resolveOnlineRound(input.gameId, input.roundId, input.accessToken);
      assertPhoneConfirmed(round, online.requirePhoneCode);
      await assertPuzzleCompleted(round.id, "ONLINE");
      return drawPrizeForRound(round.id);
    } catch (onlineError) {
      return toFailure(onlineError);
    }
  });

export const answerOnlineQuiz = base
  .route({ method: "POST", path: "/play/online/:gameId/quiz", summary: "Finish a quiz round online", tags: ["Play"] })
  .input(
    z.object({
      ...roundInput,
      answers: z.array(z.object({ questionId: z.string().max(40), optionIndex: z.number().int().min(0).max(3).nullable(), elapsedMs: z.number().int().min(0).max(600_000) })).max(20),
    }),
  )
  .handler(async ({ input }) => {
    try {
      const { game, online } = await loadOpenOnlineGame(input.gameId);
      if (game.type !== "QUIZ") throw new OnlinePlayError("not_found");
      const round = await resolveOnlineRound(input.gameId, input.roundId, input.accessToken);
      assertPhoneConfirmed(round, online.requirePhoneCode);
      return finishQuizRound(round.id, input.answers);
    } catch (onlineError) {
      return toFailure(onlineError);
    }
  });

export const saveOnlinePuzzle = base
  .route({ method: "POST", path: "/play/online/:gameId/puzzle", summary: "Save the puzzle progress online", tags: ["Play"] })
  .input(z.object({ ...roundInput, progress: z.string().max(PUZZLE_PROGRESS_MAX_CHARS) }))
  .handler(async ({ input }) => {
    try {
      const { online } = await loadOpenOnlineGame(input.gameId);
      const round = await resolveOnlineRound(input.gameId, input.roundId, input.accessToken);
      // Quem pegou a jogada por outro celular só mexe nela depois do código (spec 0210, seção 4).
      assertPhoneConfirmed(round, online.requirePhoneCode);
      return { kind: "saved" as const, ...(await saveRoundProgress(round.id, input.progress)) };
    } catch (onlineError) {
      if (onlineError instanceof PuzzleProgressError) return { kind: "skipped" as const, reason: onlineError.reason };
      return toFailure(onlineError);
    }
  });

/**
 * Volta à jogada no mesmo navegador (specs 0209 e 0210): só quem tem o segredo lê o andamento.
 * Jogada já sorteada devolve o mesmo resultado, se a pessoa não puder jogar de novo e, com código ligado, já o confirmou.
 */
export const getOnlinePuzzle = base
  .route({ method: "POST", path: "/play/online/:gameId/puzzle/load", summary: "Load the saved progress or result online", tags: ["Play"] })
  .input(z.object(roundInput))
  .handler(async ({ input }) => {
    try {
      const { game, online } = await loadOpenOnlineGame(input.gameId);
      const round = await resolveOnlineRound(input.gameId, input.roundId, input.accessToken);
      const saved = await prisma.playRound.findUnique({
        where: { id: round.id },
        select: { status: true, puzzleProgress: true, phoneHash: true, prizeCode: true, prize: { select: { id: true, name: true, imageUrl: true, color: true, isLosing: true } } },
      });
      const isConfirmed = !online.requirePhoneCode || Boolean(round.phoneVerifiedAt);
      const canShowResult =
        saved?.status === "PLAYED" && saved.prize && isConfirmed && (await hasReachedPlayLimit(game, saved.phoneHash));
      return {
        kind: "loaded" as const,
        isOpen: saved?.status === "REGISTERED",
        puzzleProgress: saved?.status === "REGISTERED" ? (saved.puzzleProgress ?? null) : null,
        drawn: canShowResult && saved?.prize ? { prize: saved.prize, prizeCode: saved.prizeCode } : null,
      };
    } catch (onlineError) {
      return toFailure(onlineError);
    }
  });
