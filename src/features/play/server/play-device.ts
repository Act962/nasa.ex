import "server-only";
import prisma from "@/lib/prisma";
import { sha256 } from "./play-secrets";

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
