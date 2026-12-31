import z from "zod";
import { listGalleryPhotos, PHOTO_SLIDE_FILTERS } from "@/features/play/server/photo-gallery";
import { setScreenStatus } from "@/features/play/server/photo-slideshow";
import prisma from "@/lib/prisma";
import { Prisma } from "@/generated/prisma/client";
import { hasAppPermission } from "@/features/permissions/server/app-permission";
import { wordsForLevel } from "@/features/play/lib/word-search-grid";
import { PLAY_APP_KEY } from "@/features/play/lib/play-constants";
import { playProcedure } from "./procedure";
import { PLAY_DEFAULT_TITLE, PLAY_GAME_TYPES, PLAY_LIMITS, PLAY_REGISTRATION_MODES, parsePlayGameSettings, playExtraSettingsSchema, playGameSettingsSchema, settingsFromBrandKit } from "@/features/play/lib/play-settings";
import { hashPin, isValidPin } from "@/features/play/server/play-secrets";

// Jogos do Órbita Play no painel (spec 0204, RF-1 a RF-6).

async function findGameInOrg(gameId: string, organizationId: string) {
  return prisma.playGame.findFirst({ where: { id: gameId, organizationId }, select: { id: true, type: true, settings: true, registrationMode: true, leadTrackingId: true } });
}

function startOfTodayBrt(): Date {
  const brt = new Date(Date.now() - 3 * 60 * 60 * 1000);
  return new Date(Date.UTC(brt.getUTCFullYear(), brt.getUTCMonth(), brt.getUTCDate(), 3, 0, 0));
}

export const listGames = playProcedure("canView")
  .route({ method: "GET", path: "/play/games", summary: "List Órbita Play games", tags: ["Play"] })
  .handler(async ({ context }) => {
    const games = await prisma.playGame.findMany({
      where: { organizationId: context.org.id },
      orderBy: { createdAt: "desc" },
      take: 200,
      select: { id: true, name: true, type: true, isActive: true, registrationMode: true, settings: true, createdAt: true, _count: { select: { rounds: { where: { status: "PLAYED" } } } } },
    });
    return {
      games: games.map((game) => ({
        id: game.id,
        name: game.name,
        type: game.type,
        isActive: game.isActive,
        registrationMode: game.registrationMode,
        createdAt: game.createdAt,
        playedCount: game._count.rounds,
        settings: parsePlayGameSettings(game.settings),
      })),
    };
  });

export const getGame = playProcedure("canView")
  .route({ method: "GET", path: "/play/games/:gameId", summary: "Get an Órbita Play game", tags: ["Play"] })
  .input(z.object({ gameId: z.string() }))
  .handler(async ({ input, context, errors }) => {
    const game = await prisma.playGame.findFirst({
      where: { id: input.gameId, organizationId: context.org.id },
      select: {
        id: true,
        name: true,
        type: true,
        formId: true,
        registrationMode: true,
        leadTrackingId: true,
        leadStatusId: true,
        brandKitId: true,
        settings: true,
        playLimit: true,
        idleSeconds: true,
        isActive: true,
        adminPinHash: true,
        createdById: true,
        form: { select: { id: true, name: true, published: true } },
        prizes: { orderBy: { order: "asc" }, select: { id: true, name: true, imageUrl: true, color: true, weight: true, stockTotal: true, stockLeft: true, isLosing: true, isActive: true, order: true } },
        deviceLinks: {
          orderBy: { createdAt: "desc" },
          select: { device: { select: { id: true, name: true, revokedAt: true, lastSeenAt: true, createdAt: true, mode: true, gameId: true, _count: { select: { games: true } } } } },
        },
      },
    });
    if (!game) throw errors.NOT_FOUND({ message: "Jogo não encontrado" });
    const [playedToday, playedTotal] = await Promise.all([
      prisma.playRound.count({ where: { gameId: game.id, status: "PLAYED", playedAt: { gte: startOfTodayBrt() } } }),
      prisma.playRound.count({ where: { gameId: game.id, status: "PLAYED" } }),
    ]);
    const { adminPinHash, deviceLinks, createdById, ...rest } = game;
    // Lixeira só aparece para quem pode de fato excluir: permissão de excluir no app e ser quem criou.
    const canDelete = (await hasAppPermission(context.org.id, context.user.id, PLAY_APP_KEY, "canDelete")) && (await canDeletePlayGame(createdById, context.user.id, context.org.id));
    // Aparelhos em que este jogo está liberado (spec 0208, RF-5).
    const devices = deviceLinks.map(({ device: { _count, ...device } }) => ({ ...device, gamesCount: _count.games, isCurrentGame: device.gameId === game.id }));
    return {
      game: { ...rest, devices, settings: parsePlayGameSettings(game.settings), hasAdminPin: Boolean(adminPinHash), canDelete },
      stats: { playedToday, playedTotal },
    };
  });

export const listGameOptions = playProcedure("canView")
  .route({ method: "GET", path: "/play/options", summary: "Forms and brand kits for Órbita Play", tags: ["Play"] })
  .handler(async ({ context }) => {
    const [forms, brandKits, trackings] = await Promise.all([
      prisma.form.findMany({ where: { organizationId: context.org.id }, orderBy: { createdAt: "desc" }, take: 200, select: { id: true, name: true, published: true } }),
      prisma.brandKit.findMany({ where: { organizationId: context.org.id }, orderBy: { createdAt: "asc" }, take: 100, select: { id: true, name: true } }),
      prisma.tracking.findMany({
        where: { organizationId: context.org.id, isArchived: false },
        orderBy: { name: "asc" },
        take: 200,
        select: {
          id: true,
          name: true,
          whatsappInstance: { select: { provider: true, status: true } },
          status: { orderBy: { order: "asc" }, take: 50, select: { id: true, name: true } },
        },
      }),
    ]);
    return {
      forms,
      brandKits,
      trackings: trackings.map((tracking) => ({
        id: tracking.id,
        name: tracking.name,
        statuses: tracking.status,
        hasOfficialNumber: tracking.whatsappInstance?.provider === "META_CLOUD",
      })),
    };
  });

export const createGame = playProcedure("canCreate")
  .route({ method: "POST", path: "/play/games", summary: "Create an Órbita Play game", tags: ["Play"] })
  .input(z.object({ type: z.enum(PLAY_GAME_TYPES), name: z.string().trim().min(1).max(80), brandKitId: z.string().nullable().optional() }))
  .handler(async ({ input, context, errors }) => {
    let settings = parsePlayGameSettings({});
    settings = { ...settings, texts: { ...settings.texts, title: PLAY_DEFAULT_TITLE[input.type] } };
    // Foto Totem não tem prêmio: o aceite de contato fala da foto (spec 0206).
    if (input.type === "PHOTO") {
      settings = {
        ...settings,
        texts: { ...settings.texts, startButton: "Tirar minha foto" },
        registration: { ...settings.registration, title: "Cadastre-se para tirar a foto", contactText: "Aceito receber minha foto pelo WhatsApp." },
      };
    }
    if (input.brandKitId) {
      const brandKit = await prisma.brandKit.findFirst({ where: { id: input.brandKitId, organizationId: context.org.id }, select: { palette: true, logos: true, fontHeading: true } });
      if (!brandKit) throw errors.NOT_FOUND({ message: "Kit da marca não encontrado" });
      settings = parsePlayGameSettings({ ...settings, ...settingsFromBrandKit(brandKit) });
    }
    const game = await prisma.playGame.create({
      data: {
        organizationId: context.org.id,
        type: input.type,
        name: input.name,
        brandKitId: input.brandKitId ?? null,
        settings: settings as unknown as Prisma.InputJsonValue,
        createdById: context.user.id,
        prizes: {
          create:
            input.type === "PHOTO"
              ? []
              : [
                  { name: "Brinde", color: settings.colors.primary, weight: 1, stockTotal: 10, stockLeft: 10, order: 0 },
                  { name: "Não foi dessa vez", color: "#64748b", weight: 2, isLosing: true, order: 1 },
                ],
        },
      },
      select: { id: true },
    });
    return { gameId: game.id };
  });

export const updateGame = playProcedure("canEdit")
  .route({ method: "PATCH", path: "/play/games/:gameId", summary: "Update an Órbita Play game", tags: ["Play"] })
  .input(
    z.object({
      gameId: z.string(),
      name: z.string().trim().min(1).max(80).optional(),
      formId: z.string().nullable().optional(),
      registrationMode: z.enum(PLAY_REGISTRATION_MODES).optional(),
      leadTrackingId: z.string().nullable().optional(),
      leadStatusId: z.string().nullable().optional(),
      brandKitId: z.string().nullable().optional(),
      applyBrandKit: z.boolean().optional(),
      /** Só o visual: o cadastro e o aviso vêm em `extraSettings`, para um não apagar o outro. */
      settings: playGameSettingsSchema.optional(),
      extraSettings: playExtraSettingsSchema.partial().optional(),
      playLimit: z.enum(PLAY_LIMITS).optional(),
      idleSeconds: z.number().int().min(15).max(600).optional(),
      isActive: z.boolean().optional(),
    }),
  )
  .handler(async ({ input, context, errors }) => {
    const game = await findGameInOrg(input.gameId, context.org.id);
    if (!game) throw errors.NOT_FOUND({ message: "Jogo não encontrado" });
    if (input.formId) {
      const form = await prisma.form.findFirst({ where: { id: input.formId, organizationId: context.org.id }, select: { id: true } });
      if (!form) throw errors.NOT_FOUND({ message: "Formulário não encontrado" });
    }
    // Funil e coluna precisam ser da empresa (nada de jogar lead em funil de outra org pelo id).
    if (input.leadTrackingId) {
      const tracking = await prisma.tracking.findFirst({ where: { id: input.leadTrackingId, organizationId: context.org.id }, select: { id: true } });
      if (!tracking) throw errors.NOT_FOUND({ message: "Funil não encontrado" });
    }
    if (input.leadStatusId) {
      const status = await prisma.status.findFirst({
        where: { id: input.leadStatusId, tracking: { organizationId: context.org.id }, ...(input.leadTrackingId ? { trackingId: input.leadTrackingId } : {}) },
        select: { id: true },
      });
      if (!status) throw errors.NOT_FOUND({ message: "Coluna não encontrada" });
    }
    const current = parsePlayGameSettings(game.settings);
    let settings = input.settings || input.extraSettings ? parsePlayGameSettings({ ...current, ...(input.settings ?? {}), ...(input.extraSettings ?? {}) }) : undefined;
    if (input.brandKitId && input.applyBrandKit) {
      const brandKit = await prisma.brandKit.findFirst({ where: { id: input.brandKitId, organizationId: context.org.id }, select: { palette: true, logos: true, fontHeading: true } });
      if (!brandKit) throw errors.NOT_FOUND({ message: "Kit da marca não encontrado" });
      settings = parsePlayGameSettings({ ...(settings ?? current), ...settingsFromBrandKit(brandKit) });
    }
    // Sem nenhuma palavra que caiba no nível, a grade sai vazia e o jogo nunca termina.
    if (game.type === "WORD_SEARCH" && settings && wordsForLevel(settings.wordSearchWords, settings.wordSearchLevel).length === 0) {
      throw errors.BAD_REQUEST({ message: "Nenhuma palavra cabe neste nível. Use palavras menores ou escolha um nível maior." });
    }
    // Foto pelo celular com cadastro precisa de funil para o lead; sem ele o celular travava num erro genérico (spec 0215, RF-11).
    if (game.type === "PHOTO" && input.extraSettings?.photo) {
      // Só ao salvar a aba Foto: barrar a troca do cadastro prenderia o dono, porque o funil só aparece depois dela.
      const finalRegistration = input.registrationMode ?? game.registrationMode;
      const finalTrackingId = input.leadTrackingId !== undefined ? input.leadTrackingId : game.leadTrackingId;
      if (settings?.photo.cameraSource === "VISITOR_PHONE" && finalRegistration !== "NONE" && !finalTrackingId) {
        throw errors.BAD_REQUEST({ message: "Para a foto pelo celular com cadastro, escolha \"Cadastro rápido\" e o funil na aba Cadastro e regras (ou use \"Sem cadastro\")." });
      }
    }
    // Confirmação ligada sem modelo deixaria o público preso na tela do código (spec 0207).
    if (settings?.online.requirePhoneCode && (!settings.online.codeTemplateName || !settings.online.codeTemplateLanguage)) {
      throw errors.BAD_REQUEST({ message: "Escolha o modelo de autenticação para enviar o código." });
    }
    await prisma.playGame.update({
      where: { id: game.id },
      data: {
        name: input.name,
        formId: input.formId,
        registrationMode: input.registrationMode,
        leadTrackingId: input.leadTrackingId,
        leadStatusId: input.leadStatusId,
        brandKitId: input.brandKitId,
        playLimit: input.playLimit,
        idleSeconds: input.idleSeconds,
        isActive: input.isActive,
        ...(settings ? { settings: settings as unknown as Prisma.InputJsonValue } : {}),
      },
    });
    return { settings: settings ? parsePlayGameSettings(settings) : null };
  });

export const setAdminPin = playProcedure("canEdit")
  .route({ method: "POST", path: "/play/games/:gameId/pin", summary: "Set the totem admin PIN", tags: ["Play"] })
  .input(z.object({ gameId: z.string(), pin: z.string() }))
  .handler(async ({ input, context, errors }) => {
    if (!isValidPin(input.pin)) throw errors.BAD_REQUEST({ message: "A senha precisa ter de 4 a 8 números." });
    const game = await findGameInOrg(input.gameId, context.org.id);
    if (!game) throw errors.NOT_FOUND({ message: "Jogo não encontrado" });
    await prisma.$transaction([
      prisma.playGame.update({ where: { id: game.id }, data: { adminPinHash: hashPin(input.pin) } }),
      prisma.playDevice.updateMany({ where: { games: { some: { gameId: game.id } } }, data: { pinFailures: 0, pinLockedUntil: null } }),
    ]);
    return { ok: true };
  });

export const deleteGame = playProcedure("canDelete")
  .route({ method: "DELETE", path: "/play/games/:gameId", summary: "Delete an Órbita Play game", tags: ["Play"] })
  .input(z.object({ gameId: z.string(), confirmName: z.string().max(120) }))
  .handler(async ({ input, context, errors }) => {
    const game = await prisma.playGame.findFirst({ where: { id: input.gameId, organizationId: context.org.id }, select: { id: true, name: true, createdById: true } });
    if (!game) throw errors.NOT_FOUND({ message: "Jogo não encontrado" });
    if (!(await canDeletePlayGame(game.createdById, context.user.id, context.org.id))) {
      throw errors.FORBIDDEN({ message: "Só quem criou o jogo pode excluí-lo." });
    }
    if (normalizeGameName(input.confirmName) !== normalizeGameName(game.name)) {
      throw errors.BAD_REQUEST({ message: "Digite o nome do jogo exatamente como está para confirmar." });
    }
    await prisma.playGame.delete({ where: { id: game.id } });
    return { ok: true };
  });

function normalizeGameName(name: string): string {
  return name.trim().replace(/\s+/g, " ").toLocaleLowerCase("pt-BR");
}

/** Exclusão só por quem criou. Jogo antigo, sem criador gravado: o dono da empresa. */
async function canDeletePlayGame(createdById: string | null, userId: string, organizationId: string): Promise<boolean> {
  if (createdById && createdById === userId) return true;
  const [member, creator] = await Promise.all([
    prisma.member.findFirst({ where: { organizationId, userId }, select: { role: true } }),
    createdById ? prisma.member.findFirst({ where: { organizationId, userId: createdById }, select: { id: true } }) : null,
  ]);
  // Quem criou saiu da empresa (ou não foi gravado): o dono exclui.
  return member?.role === "owner" && !creator;
}

export const listRounds = playProcedure("canView")
  .route({ method: "GET", path: "/play/games/:gameId/rounds", summary: "List plays of a game", tags: ["Play"] })
  .input(z.object({ gameId: z.string(), cursor: z.string().nullable().optional() }))
  .handler(async ({ input, context, errors }) => {
    const game = await findGameInOrg(input.gameId, context.org.id);
    if (!game) throw errors.NOT_FOUND({ message: "Jogo não encontrado" });
    const PAGE_SIZE = 50;
    const rounds = await prisma.playRound.findMany({
      where: { gameId: game.id, status: "PLAYED" },
      orderBy: { playedAt: "desc" },
      take: PAGE_SIZE + 1,
      ...(input.cursor ? { cursor: { id: input.cursor }, skip: 1 } : {}),
      select: {
        id: true,
        playedAt: true,
        contactConsent: true,
        whatsappSentAt: true,
        whatsappError: true,
        emailSentAt: true,
        emailError: true,
        channel: true,
        prizeCode: true,
        prize: { select: { name: true, isLosing: true } },
        lead: { select: { id: true, name: true, trackingId: true } },
        device: { select: { name: true } },
        photoKey: true,
        screenConsent: true,
        screenStatus: true,
      },
    });
    const hasMore = rounds.length > PAGE_SIZE;
    const page = hasMore ? rounds.slice(0, PAGE_SIZE) : rounds;
    return { rounds: page, nextCursor: hasMore ? page[page.length - 1].id : null };
  });

/** Galeria das fotos do Foto Totem (spec 0215): miniaturas, situação no slide e filtros. */
export const listGamePhotos = playProcedure("canView")
  .route({ method: "GET", path: "/play/games/:gameId/photos", summary: "List photos of a Foto Totem game", tags: ["Play"] })
  .input(z.object({ gameId: z.string(), page: z.number().int().min(0).max(1000).default(0), day: z.string().nullable().optional(), slide: z.enum(PHOTO_SLIDE_FILTERS).default("ALL") }))
  .handler(async ({ input, context, errors }) => {
    const game = await findGameInOrg(input.gameId, context.org.id);
    if (!game) throw errors.NOT_FOUND({ message: "Jogo não encontrado" });
    return listGalleryPhotos(game.id, { day: input.day, slide: input.slide }, input.page);
  });

/** Cópia com estoque cheio, sem jogadas nem aparelhos: o mesmo jogo no evento e online (spec 0207, RF-5). */
export const duplicateGame = playProcedure("canCreate")
  .route({ method: "POST", path: "/play/games/:gameId/duplicate", summary: "Duplicate an Órbita Play game", tags: ["Play"] })
  .input(z.object({ gameId: z.string() }))
  .handler(async ({ input, context, errors }) => {
    const source = await prisma.playGame.findFirst({
      where: { id: input.gameId, organizationId: context.org.id },
      select: {
        type: true,
        name: true,
        formId: true,
        brandKitId: true,
        registrationMode: true,
        leadTrackingId: true,
        leadStatusId: true,
        settings: true,
        adminPinHash: true,
        playLimit: true,
        idleSeconds: true,
        prizes: { orderBy: { order: "asc" }, select: { name: true, imageUrl: true, color: true, weight: true, stockTotal: true, isLosing: true, isActive: true, order: true } },
      },
    });
    if (!source) throw errors.NOT_FOUND({ message: "Jogo não encontrado" });
    const settings = parsePlayGameSettings(source.settings);
    // A cópia nasce com o link aberto desligado: quem duplica decide onde ela vai rodar.
    const copiedSettings = { ...settings, online: { ...settings.online, isEnabled: false } };
    const copy = await prisma.playGame.create({
      data: {
        organizationId: context.org.id,
        type: source.type,
        name: `${source.name} (cópia)`.slice(0, 80),
        formId: source.formId,
        brandKitId: source.brandKitId,
        registrationMode: source.registrationMode,
        leadTrackingId: source.leadTrackingId,
        leadStatusId: source.leadStatusId,
        settings: copiedSettings as unknown as Prisma.InputJsonValue,
        adminPinHash: source.adminPinHash,
        playLimit: source.playLimit,
        idleSeconds: source.idleSeconds,
        createdById: context.user.id,
        prizes: { create: source.prizes.map((prize) => ({ ...prize, stockLeft: prize.stockTotal })) },
      },
      select: { id: true },
    });
    return { gameId: copy.id };
  });

/** Tirar do slide ou aprovar pela aba Jogadas (spec 0213, RF-8). */
export const setRoundScreenStatus = playProcedure("canEdit")
  .route({ method: "POST", path: "/play/games/:gameId/rounds/:roundId/screen-status", summary: "Hide or approve a slideshow photo", tags: ["Play"] })
  .input(z.object({ gameId: z.string(), roundId: z.string(), status: z.enum(["APPROVED", "HIDDEN"]) }))
  .handler(async ({ input, context, errors }) => {
    const game = await findGameInOrg(input.gameId, context.org.id);
    if (!game) throw errors.NOT_FOUND({ message: "Jogo não encontrado" });
    if (!(await setScreenStatus(game.id, input.roundId, input.status))) throw errors.NOT_FOUND({ message: "Foto não encontrada" });
    return { ok: true };
  });
