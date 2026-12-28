import z from "zod";
import prisma from "@/lib/prisma";
import { base } from "@/app/middlewares/base";
import { playProcedure } from "./procedure";
import { PlayDeviceError, listDeviceGames, resolvePlayDeviceByToken } from "@/features/play/server/play-device";
import { hashPin, newDeviceToken, PIN_LOCK_MS, PIN_MAX_FAILURES, sha256, signAdminUnlock, verifyAdminUnlock, verifyPin } from "@/features/play/server/play-secrets";

// Aparelho da empresa com vários jogos (spec 0208).

const DEVICE_UNLOCK_SCOPE = "device";
const deviceModeSchema = z.enum(["CURRENT_GAME", "MENU"]);

/** Só jogos da própria empresa entram na lista do aparelho (RS-1). */
async function gamesInOrg(gameIds: string[], organizationId: string) {
  if (gameIds.length === 0) return [];
  const games = await prisma.playGame.findMany({ where: { id: { in: gameIds }, organizationId }, select: { id: true } });
  return games.map((game) => game.id);
}

// ── Painel ──

export const listDevices = playProcedure("canView")
  .route({ method: "GET", path: "/play/devices", summary: "List the organization's totem devices", tags: ["Play"] })
  .handler(async ({ context }) => {
    const devices = await prisma.playDevice.findMany({
      where: { organizationId: context.org.id },
      orderBy: [{ revokedAt: { sort: "asc", nulls: "first" } }, { createdAt: "asc" }],
      take: 200,
      select: {
        id: true,
        name: true,
        mode: true,
        gameId: true,
        revokedAt: true,
        lastSeenAt: true,
        adminPinHash: true,
        games: { orderBy: { createdAt: "asc" }, select: { game: { select: { id: true, name: true, type: true, isActive: true } } } },
      },
    });
    return devices.map(({ adminPinHash, games, ...device }) => ({ ...device, hasDevicePin: Boolean(adminPinHash), games: games.map((link) => link.game) }));
  });

export const createOrgDevice = playProcedure("canEdit")
  .route({ method: "POST", path: "/play/devices", summary: "Create a totem device for several games", tags: ["Play"] })
  .input(z.object({ name: z.string().trim().min(1).max(60), mode: deviceModeSchema, gameIds: z.array(z.string()).max(50) }))
  .handler(async ({ input, context }) => {
    const gameIds = await gamesInOrg(input.gameIds, context.org.id);
    const token = newDeviceToken();
    const device = await prisma.playDevice.create({
      data: {
        organizationId: context.org.id,
        name: input.name,
        mode: input.mode,
        gameId: input.mode === "CURRENT_GAME" ? (gameIds[0] ?? null) : null,
        tokenHash: sha256(token),
        games: { create: gameIds.map((gameId) => ({ gameId })) },
      },
      select: { id: true },
    });
    // A chave sai só agora: no banco fica apenas o hash.
    return { deviceId: device.id, token };
  });

export const updateDevice = playProcedure("canEdit")
  .route({ method: "POST", path: "/play/devices/:deviceId", summary: "Update a totem device", tags: ["Play"] })
  .input(
    z.object({
      deviceId: z.string(),
      name: z.string().trim().min(1).max(60).optional(),
      mode: deviceModeSchema.optional(),
      gameIds: z.array(z.string()).max(50).optional(),
      currentGameId: z.string().nullable().optional(),
    }),
  )
  .handler(async ({ input, context, errors }) => {
    const device = await prisma.playDevice.findFirst({
      where: { id: input.deviceId, organizationId: context.org.id },
      select: { id: true, gameId: true, games: { select: { gameId: true } } },
    });
    if (!device) throw errors.NOT_FOUND({ message: "Aparelho não encontrado" });

    const allowedIds = input.gameIds ? await gamesInOrg(input.gameIds, context.org.id) : device.games.map((link) => link.gameId);
    let currentGameId = input.currentGameId === undefined ? device.gameId : input.currentGameId;
    if (currentGameId && !allowedIds.includes(currentGameId)) {
      if (input.currentGameId) throw errors.BAD_REQUEST({ message: "Esse jogo não está liberado neste aparelho." });
      currentGameId = allowedIds[0] ?? null;
    }

    await prisma.$transaction([
      ...(input.gameIds
        ? [
            prisma.playDeviceGame.deleteMany({ where: { deviceId: device.id, gameId: { notIn: allowedIds } } }),
            prisma.playDeviceGame.createMany({ data: allowedIds.map((gameId) => ({ deviceId: device.id, gameId })), skipDuplicates: true }),
          ]
        : []),
      prisma.playDevice.update({ where: { id: device.id }, data: { name: input.name, mode: input.mode, gameId: currentGameId } }),
    ]);
    return { ok: true };
  });

export const setDevicePin = playProcedure("canEdit")
  .route({ method: "POST", path: "/play/devices/:deviceId/pin", summary: "Set the device switch PIN", tags: ["Play"] })
  .input(z.object({ deviceId: z.string(), pin: z.string().regex(/^\d{4,8}$/) }))
  .handler(async ({ input, context, errors }) => {
    const device = await prisma.playDevice.findFirst({ where: { id: input.deviceId, organizationId: context.org.id }, select: { id: true } });
    if (!device) throw errors.NOT_FOUND({ message: "Aparelho não encontrado" });
    await prisma.playDevice.update({ where: { id: device.id }, data: { adminPinHash: hashPin(input.pin), pinFailures: 0, pinLockedUntil: null } });
    return { ok: true };
  });

// ── Totem (público, só com a chave do aparelho) ──

const deviceTokenInput = { deviceToken: z.string().min(20).max(200) };
const DEVICE_MESSAGES: Record<PlayDeviceError["reason"], string> = {
  invalid: "Aparelho não vinculado.",
  revoked: "Aparelho desconectado. Chame o responsável.",
  inactive: "Aparelho pausado.",
};

async function deviceByTokenOrThrow(deviceToken: string, errors: { UNAUTHORIZED: (options: { message: string }) => Error }) {
  try {
    return await resolvePlayDeviceByToken(deviceToken);
  } catch (deviceError) {
    if (deviceError instanceof PlayDeviceError) throw errors.UNAUTHORIZED({ message: DEVICE_MESSAGES[deviceError.reason] });
    throw deviceError;
  }
}

export const getDeviceHome = base
  .route({ method: "POST", path: "/play/device/home", summary: "Device home: mode, current game and allowed games", tags: ["Play"] })
  .input(z.object(deviceTokenInput))
  .handler(async ({ input, errors }) => {
    const device = await deviceByTokenOrThrow(input.deviceToken, errors);
    const games = (await listDeviceGames(device.id, device.organizationId)).filter((game) => game.isActive);
    const currentGameId = device.mode === "CURRENT_GAME" && games.some((game) => game.id === device.gameId) ? device.gameId : null;
    return { name: device.name, mode: device.mode, currentGameId, hasDevicePin: Boolean(device.adminPinHash), games: games.map(({ id, name, type }) => ({ id, name, type })) };
  });

export const unlockDevice = base
  .route({ method: "POST", path: "/play/device/unlock", summary: "Unlock game switching on the device", tags: ["Play"] })
  .input(z.object({ ...deviceTokenInput, pin: z.string().max(12) }))
  .handler(async ({ input, errors }) => {
    const device = await deviceByTokenOrThrow(input.deviceToken, errors);
    if (device.pinLockedUntil && device.pinLockedUntil > new Date()) return { kind: "locked" as const, lockedUntil: device.pinLockedUntil };
    if (!device.adminPinHash) return { kind: "no_pin" as const };
    if (!verifyPin(input.pin, device.adminPinHash)) {
      const failures = device.pinFailures + 1;
      const lockedUntil = failures >= PIN_MAX_FAILURES ? new Date(Date.now() + PIN_LOCK_MS) : null;
      await prisma.playDevice.update({ where: { id: device.id }, data: { pinFailures: lockedUntil ? 0 : failures, pinLockedUntil: lockedUntil } });
      return lockedUntil ? { kind: "locked" as const, lockedUntil } : { kind: "wrong" as const, attemptsLeft: PIN_MAX_FAILURES - failures };
    }
    await prisma.playDevice.update({ where: { id: device.id }, data: { pinFailures: 0, pinLockedUntil: null } });
    return { kind: "unlocked" as const, unlockToken: signAdminUnlock(DEVICE_UNLOCK_SCOPE, device.id) };
  });

export const switchDeviceGame = base
  .route({ method: "POST", path: "/play/device/switch", summary: "Switch the device's current game", tags: ["Play"] })
  .input(z.object({ ...deviceTokenInput, unlockToken: z.string(), gameId: z.string() }))
  .handler(async ({ input, errors }) => {
    const device = await deviceByTokenOrThrow(input.deviceToken, errors);
    if (!verifyAdminUnlock(input.unlockToken, DEVICE_UNLOCK_SCOPE, device.id)) throw errors.UNAUTHORIZED({ message: "Senha expirada. Digite de novo." });
    const games = await listDeviceGames(device.id, device.organizationId);
    if (!games.some((game) => game.id === input.gameId && game.isActive)) throw errors.FORBIDDEN({ message: "Esse jogo não está liberado neste aparelho." });
    await prisma.playDevice.update({ where: { id: device.id }, data: { gameId: input.gameId } });
    return { ok: true };
  });
