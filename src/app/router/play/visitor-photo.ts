import z from "zod";
import prisma from "@/lib/prisma";
import { base } from "@/app/middlewares/base";
import { trackingParamsSchema } from "@/lib/tracking/tracking-params";
import { parsePlayGameSettings, photoShowsOn, toDeviceSafeSettings } from "@/features/play/lib/play-settings";
import { PlayDeviceError, resolvePlayDevice } from "@/features/play/server/play-device";
import { registerPlayer } from "@/features/play/server/register-player";
import { decodePhotoDataUrl, savePlayPhoto } from "@/features/play/server/play-photo";
import { hasReachedIpLimit, newOnlineAccessToken, onlineIpHash, OnlinePlayError, resolveOnlineRound } from "@/features/play/server/play-online";
import { sha256 } from "@/features/play/server/play-secrets";
import {
  attachVisitorKey,
  countVisitorPhotos,
  deleteVisitorPhoto,
  findReturningVisitor,
  listVisitorPhotos,
  setVisitorPhotoSlide,
  visitorKeyHashFor,
} from "@/features/play/server/visitor-key";
import {
  currentVisitorPass,
  listScreenPhotos,
  loadVisitorPhotoGame,
  VISITOR_IP_HOURLY_LIMIT,
  VisitorPhotoError,
  isApprovedForScreen,
} from "@/features/play/server/visitor-photo";

// Foto Totem com o celular do visitante (spec 0211). O celular entra pelo QR do telão (passe que muda a cada 2 min);
// depois do cadastro, a jogada tem um segredo que só aquele navegador conhece (como no modo online, 0207).

const VISITOR_MESSAGES = {
  expired: "Este QR venceu. Leia de novo o QR que está no totem.",
  unavailable: "Este jogo não está disponível.",
  limit: "Você já participou ou o limite de fotos foi atingido. Tente mais tarde.",
  not_found: "Foto não encontrada. Leia o QR do totem de novo.",
} as const;

type VisitorFailure = { kind: "error"; reason: keyof typeof VISITOR_MESSAGES; message: string };

function toFailure(visitorError: unknown): VisitorFailure {
  if (visitorError instanceof VisitorPhotoError) return { kind: "error", reason: visitorError.reason, message: VISITOR_MESSAGES[visitorError.reason] };
  if (visitorError instanceof OnlinePlayError) {
    const reason = visitorError.reason === "limit" ? "limit" : visitorError.reason === "not_found" ? "not_found" : "unavailable";
    return { kind: "error", reason, message: VISITOR_MESSAGES[reason] };
  }
  throw visitorError;
}

/** Cadastro sem funil escolhido: quem resolve é a organização, não quem está com o celular (spec 0215, RF-11). */
const MISSING_TRACKING_MESSAGE = "Este jogo ainda não está pronto para receber cadastros. Avise a organização do evento.";

const passInput = { gameId: z.string().max(40), pass: z.string().min(10).max(80) };
/** Chave do visitante guardada no navegador, por jogo (spec 0216). */
const visitorKeySchema = z.string().min(32).max(100);

/** Jogo Foto Totem que existe e está ativo: "Minhas fotos" abre sem o QR (spec 0216, RF-8). */
async function loadPhotoGameForVisitor(gameId: string) {
  return prisma.playGame.findFirst({ where: { id: gameId, type: "PHOTO" }, select: { id: true, name: true, settings: true } });
}

export const getVisitorPhotoGame = base
  .route({ method: "GET", path: "/play/visitor-photo/:gameId", summary: "Photo Totem game for the visitor phone", tags: ["Play"] })
  .input(z.object({ ...passInput, visitorKey: visitorKeySchema.optional() }))
  .handler(async ({ input }) => {
    try {
      const { game, settings } = await loadVisitorPhotoGame(input.gameId, input.pass);
      const hasRegistration = game.registrationMode !== "NONE";
      // Quem já se cadastrou neste navegador vai direto para a câmera (spec 0216, RF-5).
      let visitor: { isKnown: boolean; firstName: string | null; photoCount: number } = { isKnown: false, firstName: null, photoCount: 0 };
      if (input.visitorKey) {
        const keyHash = visitorKeyHashFor(game.id, input.visitorKey);
        const [returning, photoCount] = await Promise.all([findReturningVisitor(game.id, keyHash), countVisitorPhotos(game.id, keyHash)]);
        const canReuse = Boolean(returning) && (!hasRegistration || Boolean(returning?.lead?.phone));
        visitor = { isKnown: canReuse, firstName: returning?.lead?.name?.split(" ")[0] ?? null, photoCount };
      }
      return { kind: "ok" as const, game: { id: game.id, name: game.name, settings: toDeviceSafeSettings(settings), hasRegistration }, visitor };
    } catch (visitorError) {
      return toFailure(visitorError);
    }
  });

export const startVisitorPhoto = base
  .route({ method: "POST", path: "/play/visitor-photo/:gameId/start", summary: "Register the visitor before the photo", tags: ["Play"] })
  .input(
    z.object({
      ...passInput,
      clientRoundId: z.string().min(8).max(80),
      visitorKey: visitorKeySchema.optional(),
      /** Reaproveita o cadastro da última jogada desta chave (spec 0216, RF-5). */
      reuseRegistration: z.boolean().optional(),
      /** Ausente em jogo "Sem cadastro" (spec 0215, RF-8) e ao reaproveitar o cadastro. */
      quick: z
        .object({
          name: z.string().trim().min(2).max(80),
          phone: z.string().trim().min(10).max(20),
          email: z.string().trim().email().max(160).nullable(),
          acceptsPrivacy: z.boolean(),
          acceptsContact: z.boolean(),
          acceptsImage: z.boolean(),
          acceptsScreen: z.boolean().optional(),
        })
        .nullable(),
      tracking: trackingParamsSchema.optional(),
    }),
  )
  .handler(async ({ input, context }) => {
    try {
      const { game, deviceId } = await loadVisitorPhotoGame(input.gameId, input.pass);
      const ipHash = onlineIpHash(context.headers);
      if (await hasReachedIpLimit(game.id, ipHash, VISITOR_IP_HOURLY_LIMIT)) throw new OnlinePlayError("limit");
      const accessToken = newOnlineAccessToken();
      // Com cadastro, no celular é sempre o rápido (telefone para o limite e aceite de imagem, spec 0211).
      // "Sem cadastro" (spec 0215): jogada sem lead e sem telefone; o freio é o limite por conexão.
      const isWithoutRegistration = game.registrationMode === "NONE";
      const visitorKeyHash = input.visitorKey ? visitorKeyHashFor(game.id, input.visitorKey) : null;
      let quick = input.quick ?? undefined;
      if (!isWithoutRegistration && !quick && input.reuseRegistration && visitorKeyHash) {
        const returning = await findReturningVisitor(game.id, visitorKeyHash);
        if (returning?.lead?.phone) {
          quick = {
            name: returning.lead.name,
            phone: returning.lead.phone,
            email: returning.lead.email ?? null,
            acceptsPrivacy: true,
            acceptsContact: returning.contactConsent,
            acceptsImage: returning.imageConsent,
            acceptsScreen: returning.screenConsent,
          };
        }
      }
      if (!isWithoutRegistration && !quick) return { kind: "needs_registration" as const };
      const registered = await registerPlayer({
        headers: context.headers,
        game: { ...game, registrationMode: isWithoutRegistration ? "NONE" : "QUICK" },
        deviceId,
        online: { accessTokenHash: sha256(accessToken), ipHash },
        clientRoundId: input.clientRoundId,
        responseJson: null,
        quick: isWithoutRegistration ? undefined : quick,
        tracking: input.tracking,
      });
      if (registered.kind === "already_played") throw new OnlinePlayError("limit");
      if (registered.kind !== "registered") return { kind: "error" as const, reason: "unavailable" as const, message: MISSING_TRACKING_MESSAGE };
      if (visitorKeyHash) await attachVisitorKey(registered.roundId, visitorKeyHash);
      return { kind: "registered" as const, roundId: registered.roundId, accessToken };
    } catch (visitorError) {
      return toFailure(visitorError);
    }
  });

export const uploadVisitorPhoto = base
  .route({ method: "POST", path: "/play/visitor-photo/:gameId/photo", summary: "Save the visitor photo", tags: ["Play"] })
  .input(z.object({ gameId: z.string().max(40), roundId: z.string().max(40), accessToken: z.string().min(20).max(80), photo: z.string().max(6_000_000), acceptsScreen: z.boolean().optional() }))
  .handler(async ({ input, errors }) => {
    try {
      await resolveOnlineRound(input.gameId, input.roundId, input.accessToken);
      // Só jogada do celular do visitante: canal online, presa a um aparelho, num Foto Totem.
      const round = await prisma.playRound.findFirst({
        where: { id: input.roundId, gameId: input.gameId, channel: "ONLINE", deviceId: { not: null }, game: { type: "PHOTO" } },
        select: { id: true, organizationId: true, photoKey: true, imageConsent: true, screenConsent: true, game: { select: { settings: true, registrationMode: true } } },
      });
      if (!round) throw new OnlinePlayError("not_found");
      // Sem cadastro, o aceite do slide vem da caixinha antes de salvar (spec 0215, RF-9). Com cadastro, vale o do cadastro.
      const screenConsent = round.game.registrationMode === "NONE" ? input.acceptsScreen === true : round.screenConsent;
      if (screenConsent !== round.screenConsent && !round.photoKey) await prisma.playRound.update({ where: { id: round.id }, data: { screenConsent } });
      const photo = decodePhotoDataUrl(input.photo);
      if (!photo) throw errors.BAD_REQUEST({ message: "Foto inválida ou maior que 4 MB." });
      const saved = await savePlayPhoto(round, photo);
      return { kind: "saved" as const, photoPagePath: saved.photoPagePath, isOnScreen: round.imageConsent || (await isApprovedForScreen(round.id)) };
    } catch (visitorError) {
      return toFailure(visitorError);
    }
  });

/** Telão em "Celular do visitante": o QR da vez e as fotos novas. O totem chama a cada poucos segundos. */
export const getVisitorScreen = base
  .route({ method: "POST", path: "/play/totem/:gameId/visitor-screen", summary: "QR pass and new visitor photos for the screen", tags: ["Play"] })
  .input(z.object({ gameId: z.string(), deviceToken: z.string().min(20).max(200), since: z.string().datetime().nullable() }))
  .handler(async ({ input, errors }) => {
    let device: Awaited<ReturnType<typeof resolvePlayDevice>>;
    try {
      device = await resolvePlayDevice(input.gameId, input.deviceToken);
    } catch (deviceError) {
      if (deviceError instanceof PlayDeviceError) throw errors.UNAUTHORIZED({ message: "Aparelho não vinculado a este jogo." });
      throw deviceError;
    }
    const game = await prisma.playGame.findUniqueOrThrow({ where: { id: input.gameId }, select: { settings: true } });
    const { photo } = parsePlayGameSettings(game.settings);
    const { pass, expiresAt } = currentVisitorPass(device.id, input.gameId);
    const since = input.since ? new Date(input.since) : new Date();
    const photos = photoShowsOn(photo.showResultOn, "SCREEN")
      ? await listScreenPhotos({ deviceId: device.id, gameId: input.gameId, since, showDownloadQr: photoShowsOn(photo.downloadOn, "SCREEN") })
      : [];
    return { pass, expiresAt, serverTime: new Date(), photos };
  });

const myPhotosInput = { gameId: z.string().max(40), visitorKey: visitorKeySchema };

/** "Minhas fotos" (spec 0216, RF-8): só as fotos desta chave; abre sem o QR. */
export const listMyVisitorPhotos = base
  .route({ method: "GET", path: "/play/visitor-photo/:gameId/mine", summary: "Visitor's own photos", tags: ["Play"] })
  .input(z.object({ ...myPhotosInput, page: z.number().int().min(0).max(100).default(0) }))
  .handler(async ({ input }) => {
    const game = await loadPhotoGameForVisitor(input.gameId);
    if (!game) return { kind: "error" as const, message: VISITOR_MESSAGES.unavailable };
    const result = await listVisitorPhotos(game.id, visitorKeyHashFor(game.id, input.visitorKey), input.page);
    return { kind: "ok" as const, game: { id: game.id, name: game.name, settings: toDeviceSafeSettings(parsePlayGameSettings(game.settings)) }, ...result };
  });

export const setMyVisitorPhotoSlide = base
  .route({ method: "POST", path: "/play/visitor-photo/:gameId/mine/slide", summary: "Visitor removes or restores own photo on the slideshow", tags: ["Play"] })
  .input(z.object({ ...myPhotosInput, roundId: z.string().max(40), isOnSlide: z.boolean() }))
  .handler(async ({ input, errors }) => {
    const isChanged = await setVisitorPhotoSlide(input.gameId, visitorKeyHashFor(input.gameId, input.visitorKey), input.roundId, input.isOnSlide);
    if (!isChanged) throw errors.NOT_FOUND({ message: "Foto não encontrada." });
    return { ok: true };
  });

export const deleteMyVisitorPhoto = base
  .route({ method: "POST", path: "/play/visitor-photo/:gameId/mine/delete", summary: "Visitor deletes own photo", tags: ["Play"] })
  .input(z.object({ ...myPhotosInput, roundId: z.string().max(40) }))
  .handler(async ({ input, errors }) => {
    const isDeleted = await deleteVisitorPhoto(input.gameId, visitorKeyHashFor(input.gameId, input.visitorKey), input.roundId);
    if (!isDeleted) throw errors.NOT_FOUND({ message: "Foto não encontrada." });
    return { ok: true };
  });
