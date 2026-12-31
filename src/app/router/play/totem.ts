import z from "zod";
import prisma from "@/lib/prisma";
import { Prisma } from "@/generated/prisma/client";
import { base } from "@/app/middlewares/base";
import { trackingParamsSchema } from "@/lib/tracking/tracking-params";
import { isDirectDrawGame, isLivePlayGame, parsePlayGameSettings, toDeviceSafeSettings } from "@/features/play/lib/play-settings";
import { PlayDeviceError, checkDevicePin, resolvePlayDevice } from "@/features/play/server/play-device";
import { registerPlayer } from "@/features/play/server/register-player";
import { drawPrizeForRound } from "@/features/play/server/draw-prize";
import { assertPuzzleCompleted, PUZZLE_PROGRESS_MAX_CHARS, PuzzleProgressError, saveRoundProgress } from "@/features/play/server/puzzle-progress";
import { finishQuizRound, getQuizRanking } from "@/features/play/server/quiz-round";
import { decodePhotoDataUrl, savePlayPhoto } from "@/features/play/server/play-photo";
import { listModerationPhotos, listSlideshowPhotos, setScreenStatus } from "@/features/play/server/photo-slideshow";
import { LIVE_ADMIN_UNLOCK_MS, signAdminUnlock, verifyAdminUnlock } from "@/features/play/server/play-secrets";
import { nextStockLeft } from "./prizes-devices";

// Rotas do totem (spec 0204, RF-8 a RF-14). Públicas, mas só para aparelho vinculado (RS-2).

const deviceInput = { gameId: z.string(), deviceToken: z.string().min(20).max(200) };

const DEVICE_MESSAGES: Record<PlayDeviceError["reason"], string> = {
  invalid: "Aparelho não vinculado a este jogo.",
  revoked: "Aparelho desconectado. Chame o responsável.",
  inactive: "Jogo pausado.",
};

async function deviceOrThrow(gameId: string, deviceToken: string, errors: { UNAUTHORIZED: (options: { message: string }) => Error }) {
  try {
    return await resolvePlayDevice(gameId, deviceToken);
  } catch (deviceError) {
    if (deviceError instanceof PlayDeviceError) throw errors.UNAUTHORIZED({ message: DEVICE_MESSAGES[deviceError.reason] });
    throw deviceError;
  }
}

export const getTotemGame = base
  .route({ method: "GET", path: "/play/totem/:gameId", summary: "Totem game config", tags: ["Play"] })
  .input(z.object(deviceInput))
  .handler(async ({ input, errors }) => {
    await deviceOrThrow(input.gameId, input.deviceToken, errors);
    const game = await prisma.playGame.findUniqueOrThrow({
      where: { id: input.gameId },
      select: {
        id: true,
        name: true,
        type: true,
        formId: true,
        registrationMode: true,
        leadTrackingId: true,
        settings: true,
        idleSeconds: true,
        isActive: true,
        adminPinHash: true,
        form: { select: { published: true } },
        prizes: { where: { isActive: true }, orderBy: { order: "asc" }, select: { id: true, name: true, imageUrl: true, color: true, isLosing: true, stockLeft: true } },
      },
    });
    // Foto Totem não tem prêmio: nunca fica "esgotado" (spec 0206, 3.3).
    const isSoldOut = game.type !== "PHOTO" && !game.prizes.some((prize) => !prize.isLosing && (prize.stockLeft === null || prize.stockLeft > 0));
    const isRegistrationAvailable =
      game.registrationMode === "QUICK" ? Boolean(game.leadTrackingId) : game.registrationMode === "FORM" ? Boolean(game.formId && game.form?.published) : true;
    // Aviso, gabarito do Quiz e modelos do código não vão para o aparelho.
    const totemSettings = toDeviceSafeSettings(parsePlayGameSettings(game.settings));
    return {
      game: {
        id: game.id,
        name: game.name,
        type: game.type,
        registrationMode: game.registrationMode,
        formId: game.registrationMode === "FORM" ? game.formId : null,
        isFormAvailable: isRegistrationAvailable,
        idleSeconds: game.idleSeconds,
        isActive: game.isActive,
        hasAdminPin: Boolean(game.adminPinHash),
        settings: totemSettings,
        // A tela só precisa do visual dos prêmios; o estoque fica no servidor.
        prizes: game.prizes.map(({ stockLeft: _stockLeft, ...prize }) => prize),
        isSoldOut,
      },
    };
  });

export const registerTotemPlayer = base
  .route({ method: "POST", path: "/play/totem/:gameId/register", summary: "Register a totem player", tags: ["Play"] })
  .input(
    z.object({
      ...deviceInput,
      clientRoundId: z.string().min(8).max(80),
      response: z.string().max(200_000).nullable(),
      quick: z
        .object({
          name: z.string().trim().min(2).max(80),
          phone: z.string().trim().min(10).max(20),
          email: z.string().trim().email().max(160).nullable(),
          acceptsPrivacy: z.boolean(),
          acceptsContact: z.boolean(),
          acceptsImage: z.boolean().optional(),
          acceptsScreen: z.boolean().optional(),
        })
        .nullable()
        .optional(),
      tracking: trackingParamsSchema.optional(),
    }),
  )
  .handler(async ({ input, context, errors }) => {
    const device = await deviceOrThrow(input.gameId, input.deviceToken, errors);
    const game = await prisma.playGame.findUniqueOrThrow({ where: { id: input.gameId }, select: { id: true, organizationId: true, type: true, formId: true, registrationMode: true, leadTrackingId: true, leadStatusId: true, playLimit: true, isActive: true, settings: true } });
    if (!game.isActive) return { kind: "inactive" as const };
    // E-mail obrigatório no jogo: cadastro sem e-mail não passa (RF-16).
    if (game.registrationMode === "QUICK" && parsePlayGameSettings(game.settings).registration.emailField === "required" && !input.quick?.email) {
      throw errors.BAD_REQUEST({ message: "Informe o e-mail." });
    }
    return registerPlayer({
      headers: context.headers,
      game,
      deviceId: device.id,
      clientRoundId: input.clientRoundId,
      responseJson: input.response,
      quick: input.quick ?? null,
      tracking: input.tracking,
    });
  });

export const drawTotemPrize = base
  .route({ method: "POST", path: "/play/totem/:gameId/draw", summary: "Draw a prize on the totem", tags: ["Play"] })
  .input(z.object({ ...deviceInput, roundId: z.string() }))
  .handler(async ({ input, errors }) => {
    const device = await deviceOrThrow(input.gameId, input.deviceToken, errors);
    const round = await prisma.playRound.findFirst({ where: { id: input.roundId, gameId: input.gameId, deviceId: device.id }, select: { id: true, game: { select: { type: true } } } });
    if (!round || !isDirectDrawGame(round.game.type)) throw errors.NOT_FOUND({ message: "Jogada não encontrada" });
    try {
      await assertPuzzleCompleted(round.id, "TOTEM");
    } catch (puzzleError) {
      if (puzzleError instanceof PuzzleProgressError) throw errors.BAD_REQUEST({ message: "Termine o quebra-cabeça para ver o prêmio." });
      throw puzzleError;
    }
    return drawPrizeForRound(round.id);
  });

export const saveTotemPuzzle = base
  .route({ method: "POST", path: "/play/totem/:gameId/puzzle", summary: "Save the puzzle progress on the totem", tags: ["Play"] })
  .input(z.object({ ...deviceInput, roundId: z.string().max(40), progress: z.string().max(PUZZLE_PROGRESS_MAX_CHARS) }))
  .handler(async ({ input, errors }) => {
    const device = await deviceOrThrow(input.gameId, input.deviceToken, errors);
    const round = await prisma.playRound.findFirst({ where: { id: input.roundId, gameId: input.gameId, deviceId: device.id }, select: { id: true } });
    if (!round) throw errors.NOT_FOUND({ message: "Jogada não encontrada" });
    try {
      return { kind: "saved" as const, ...(await saveRoundProgress(round.id, input.progress)) };
    } catch (puzzleError) {
      if (puzzleError instanceof PuzzleProgressError) return { kind: "skipped" as const, reason: puzzleError.reason };
      throw puzzleError;
    }
  });

export const unlockTotemAdmin = base
  .route({ method: "POST", path: "/play/totem/:gameId/unlock", summary: "Unlock the totem settings", tags: ["Play"] })
  .input(z.object({ ...deviceInput, pin: z.string().max(12) }))
  .handler(async ({ input, errors }) => {
    const device = await deviceOrThrow(input.gameId, input.deviceToken, errors);
    const game = await prisma.playGame.findUniqueOrThrow({ where: { id: input.gameId }, select: { adminPinHash: true, type: true } });
    if (!game.adminPinHash) return { kind: "no_pin" as const };
    const pinCheck = await checkDevicePin(device.id, input.pin, game.adminPinHash);
    if (pinCheck.kind !== "ok") return pinCheck;
    // Partida ao vivo: o admin conduz a noite toda sem digitar a senha de novo (spec 0205).
    const unlockTtlMs = isLivePlayGame(game.type) ? LIVE_ADMIN_UNLOCK_MS : undefined;
    return { kind: "unlocked" as const, unlockToken: signAdminUnlock(input.gameId, device.id, unlockTtlMs) };
  });

export const getTotemAdminData = base
  .route({ method: "POST", path: "/play/totem/:gameId/admin", summary: "Totem quick settings data", tags: ["Play"] })
  .input(z.object({ ...deviceInput, unlockToken: z.string() }))
  .handler(async ({ input, errors }) => {
    const device = await deviceOrThrow(input.gameId, input.deviceToken, errors);
    if (!verifyAdminUnlock(input.unlockToken, input.gameId, device.id)) throw errors.UNAUTHORIZED({ message: "Senha expirada. Digite de novo." });
    const game = await prisma.playGame.findUniqueOrThrow({
      where: { id: input.gameId },
      select: { isActive: true, settings: true, prizes: { orderBy: { order: "asc" }, select: { id: true, name: true, stockTotal: true, stockLeft: true, isLosing: true, isActive: true } } },
    });
    return { isActive: game.isActive, texts: parsePlayGameSettings(game.settings).texts, prizes: game.prizes };
  });

export const saveTotemQuickEdit = base
  .route({ method: "POST", path: "/play/totem/:gameId/quick-edit", summary: "Totem quick edit", tags: ["Play"] })
  .input(
    z.object({
      ...deviceInput,
      unlockToken: z.string(),
      isActive: z.boolean().optional(),
      texts: z.object({ title: z.string().max(80), startButton: z.string().max(40) }).partial().optional(),
      prizes: z
        .array(z.object({ id: z.string(), name: z.string().trim().min(1).max(60).optional(), stockTotal: z.number().int().min(0).max(1_000_000).nullable().optional(), isActive: z.boolean().optional() }))
        .max(50)
        .optional(),
    }),
  )
  .handler(async ({ input, errors }) => {
    const device = await deviceOrThrow(input.gameId, input.deviceToken, errors);
    if (!verifyAdminUnlock(input.unlockToken, input.gameId, device.id)) throw errors.UNAUTHORIZED({ message: "Senha expirada. Digite de novo." });
    const game = await prisma.playGame.findUniqueOrThrow({ where: { id: input.gameId }, select: { settings: true } });
    const settings = parsePlayGameSettings(game.settings);
    if (input.texts) settings.texts = { ...settings.texts, ...input.texts };
    await prisma.playGame.update({
      where: { id: input.gameId },
      data: { isActive: input.isActive, ...(input.texts ? { settings: settings as unknown as Prisma.InputJsonValue } : {}) },
    });
    for (const prizeEdit of input.prizes ?? []) {
      const previous = await prisma.playPrize.findFirst({ where: { id: prizeEdit.id, gameId: input.gameId }, select: { id: true, stockTotal: true, stockLeft: true } });
      if (!previous) continue;
      await prisma.playPrize.update({
        where: { id: previous.id },
        data: {
          name: prizeEdit.name,
          isActive: prizeEdit.isActive,
          ...(prizeEdit.stockTotal !== undefined ? { stockTotal: prizeEdit.stockTotal, stockLeft: nextStockLeft(previous, prizeEdit.stockTotal) } : {}),
        },
      });
    }
    return { ok: true };
  });

export const answerTotemQuiz = base
  .route({ method: "POST", path: "/play/totem/:gameId/quiz", summary: "Finish a quiz round on the totem", tags: ["Play"] })
  .input(
    z.object({
      ...deviceInput,
      roundId: z.string(),
      answers: z.array(z.object({ questionId: z.string().max(40), optionIndex: z.number().int().min(0).max(3).nullable(), elapsedMs: z.number().int().min(0).max(600_000) })).max(20),
    }),
  )
  .handler(async ({ input, errors }) => {
    const device = await deviceOrThrow(input.gameId, input.deviceToken, errors);
    const round = await prisma.playRound.findFirst({ where: { id: input.roundId, gameId: input.gameId, deviceId: device.id, game: { type: "QUIZ" } }, select: { id: true } });
    if (!round) throw errors.NOT_FOUND({ message: "Jogada não encontrada" });
    return finishQuizRound(round.id, input.answers);
  });

export const getTotemQuizRanking = base
  .route({ method: "GET", path: "/play/totem/:gameId/ranking", summary: "Quiz ranking for the big screen", tags: ["Play"] })
  .input(z.object(deviceInput))
  .handler(async ({ input, errors }) => {
    await deviceOrThrow(input.gameId, input.deviceToken, errors);
    return getQuizRanking(input.gameId);
  });

export const uploadTotemPhoto = base
  .route({ method: "POST", path: "/play/totem/:gameId/photo", summary: "Save the Photo Totem picture", tags: ["Play"] })
  .input(z.object({ ...deviceInput, roundId: z.string(), photo: z.string().max(6_000_000), acceptsScreen: z.boolean().optional() }))
  .handler(async ({ input, errors }) => {
    const device = await deviceOrThrow(input.gameId, input.deviceToken, errors);
    // Só uma jogada daquele aparelho, de um Foto Totem (spec 0206, seção 6).
    const round = await prisma.playRound.findFirst({
      where: { id: input.roundId, gameId: input.gameId, deviceId: device.id, game: { type: "PHOTO" } },
      select: { id: true, organizationId: true, photoKey: true, screenConsent: true, game: { select: { registrationMode: true } } },
    });
    if (!round) throw errors.NOT_FOUND({ message: "Jogada não encontrada" });
    // Sem cadastro, o aceite do slide vem da caixinha antes de salvar (spec 0215, RF-9).
    // Vale a última resposta: quem marcou, viu o envio falhar e desmarcou não aparece.
    const screenConsent = round.game.registrationMode === "NONE" ? input.acceptsScreen === true : round.screenConsent;
    if (screenConsent !== round.screenConsent && !round.photoKey) await prisma.playRound.update({ where: { id: round.id }, data: { screenConsent } });
    const photo = decodePhotoDataUrl(input.photo);
    if (!photo) throw errors.BAD_REQUEST({ message: "Foto inválida ou maior que 4 MB." });
    return savePlayPhoto(round, photo);
  });

/** Slide com o totem parado (spec 0213): só aparelho vinculado; sem nome nem telefone. */
export const getTotemSlideshow = base
  .route({ method: "GET", path: "/play/totem/:gameId/slideshow", summary: "Photo Totem idle slideshow", tags: ["Play"] })
  .input(z.object(deviceInput))
  .handler(async ({ input, errors }) => {
    await deviceOrThrow(input.gameId, input.deviceToken, errors);
    return { photos: await listSlideshowPhotos(input.gameId) };
  });

/** Fotos para o responsável moderar pela engrenagem (com a senha). */
export const getTotemScreenPhotos = base
  .route({ method: "GET", path: "/play/totem/:gameId/screen-photos", summary: "Photos to moderate on the totem", tags: ["Play"] })
  .input(z.object({ ...deviceInput, unlockToken: z.string() }))
  .handler(async ({ input, errors }) => {
    const device = await deviceOrThrow(input.gameId, input.deviceToken, errors);
    if (!verifyAdminUnlock(input.unlockToken, input.gameId, device.id)) throw errors.UNAUTHORIZED({ message: "Senha expirada. Digite de novo." });
    return { photos: await listModerationPhotos(input.gameId) };
  });

export const setTotemScreenStatus = base
  .route({ method: "POST", path: "/play/totem/:gameId/screen-status", summary: "Hide or approve a slideshow photo", tags: ["Play"] })
  .input(z.object({ ...deviceInput, unlockToken: z.string(), roundId: z.string(), status: z.enum(["APPROVED", "HIDDEN"]) }))
  .handler(async ({ input, errors }) => {
    const device = await deviceOrThrow(input.gameId, input.deviceToken, errors);
    if (!verifyAdminUnlock(input.unlockToken, input.gameId, device.id)) throw errors.UNAUTHORIZED({ message: "Senha expirada. Digite de novo." });
    if (!(await setScreenStatus(input.gameId, input.roundId, input.status))) throw errors.NOT_FOUND({ message: "Foto não encontrada" });
    return { ok: true };
  });
