import "server-only";
import prisma from "@/lib/prisma";
import { PIN_LOCK_MS, PIN_MAX_FAILURES, sha256, verifyPin } from "./play-secrets";

// Aparelho vinculado: só ele joga (spec 0204, RS-2), e só os jogos liberados nele (spec 0208, RS-1/RS-2).

export class PlayDeviceError extends Error {
  constructor(public readonly reason: "invalid" | "revoked" | "inactive") {
    super(reason);
  }
}

const deviceSelect = {
  id: true,
  organizationId: true,
  gameId: true,
  name: true,
  mode: true,
  adminPinHash: true,
  revokedAt: true,
  pinFailures: true,
  pinLockedUntil: true,
} as const;

/** Aparelho pela chave do link, sem olhar jogo: base da tela do aparelho (/totem/aparelho). */
export async function resolvePlayDeviceByToken(deviceToken: string) {
  const device = await prisma.playDevice.findUnique({ where: { tokenHash: sha256(deviceToken) }, select: deviceSelect });
  if (!device) throw new PlayDeviceError("invalid");
  if (device.revokedAt) throw new PlayDeviceError("revoked");
  await prisma.playDevice.update({ where: { id: device.id }, data: { lastSeenAt: new Date() } });
  return device;
}

/** Aparelho autorizado a rodar este jogo: liberado na lista dele e da mesma empresa. */
export async function resolvePlayDevice(gameId: string, deviceToken: string) {
  const device = await resolvePlayDeviceByToken(deviceToken);
  const link = await prisma.playDeviceGame.findUnique({
    where: { deviceId_gameId: { deviceId: device.id, gameId } },
    select: { game: { select: { id: true, organizationId: true, isActive: true } } },
  });
  if (!link || link.game.organizationId !== device.organizationId) throw new PlayDeviceError("invalid");
  return { ...device, game: link.game };
}

/** Jogos liberados no aparelho, para a lista de troca e o menu. Sem chance, estoque ou textos privados (RS-5). */
export async function listDeviceGames(deviceId: string, organizationId: string) {
  const links = await prisma.playDeviceGame.findMany({
    where: { deviceId, game: { organizationId } },
    orderBy: { createdAt: "asc" },
    select: { game: { select: { id: true, name: true, type: true, isActive: true } } },
  });
  return links.map((link) => link.game);
}

export type DevicePinCheck = { kind: "ok" } | { kind: "locked"; lockedUntil: Date } | { kind: "wrong"; attemptsLeft: number };

/** Tranca o aparelho quando as tentativas acabaram e devolve até quando ele está trancado, se estiver. */
async function lockDeviceIfExhausted(deviceId: string): Promise<{ lockedUntil: Date | null; failures: number }> {
  const now = new Date();
  await prisma.playDevice.updateMany({
    where: { id: deviceId, pinFailures: { gte: PIN_MAX_FAILURES } },
    data: { pinFailures: 0, pinLockedUntil: new Date(now.getTime() + PIN_LOCK_MS) },
  });
  const device = await prisma.playDevice.findUniqueOrThrow({ where: { id: deviceId }, select: { pinLockedUntil: true, pinFailures: true } });
  return { lockedUntil: device.pinLockedUntil && device.pinLockedUntil > now ? device.pinLockedUntil : null, failures: device.pinFailures };
}

/** Confere a senha do totem. A tentativa é contada antes de conferir: pedidos em paralelo não passam do limite (spec 0204). */
export async function checkDevicePin(deviceId: string, pin: string, pinHash: string): Promise<DevicePinCheck> {
  const now = new Date();
  const reserved = await prisma.playDevice.updateMany({
    where: { id: deviceId, pinFailures: { lt: PIN_MAX_FAILURES }, OR: [{ pinLockedUntil: null }, { pinLockedUntil: { lte: now } }] },
    data: { pinFailures: { increment: 1 } },
  });
  if (reserved.count === 0) {
    const { lockedUntil } = await lockDeviceIfExhausted(deviceId);
    return { kind: "locked", lockedUntil: lockedUntil ?? new Date(now.getTime() + PIN_LOCK_MS) };
  }
  if (verifyPin(pin, pinHash)) {
    await prisma.playDevice.update({ where: { id: deviceId }, data: { pinFailures: 0, pinLockedUntil: null } });
    return { kind: "ok" };
  }
  const { lockedUntil, failures } = await lockDeviceIfExhausted(deviceId);
  return lockedUntil ? { kind: "locked", lockedUntil } : { kind: "wrong", attemptsLeft: PIN_MAX_FAILURES - failures };
}
