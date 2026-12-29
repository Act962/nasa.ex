import z from "zod";
import prisma from "@/lib/prisma";
import { playProcedure } from "./procedure";
import { newDeviceToken, sha256 } from "@/features/play/server/play-secrets";

// Prêmios e aparelhos do Órbita Play (spec 0204, RF-4, RF-7, RS-2).

async function assertGameInOrg(gameId: string, organizationId: string) {
  return prisma.playGame.findFirst({ where: { id: gameId, organizationId }, select: { id: true } });
}

/** Estoque total editado: o restante anda o mesmo tanto, sem ficar negativo (caso de borda). */
export function nextStockLeft(previous: { stockTotal: number | null; stockLeft: number | null } | null, stockTotal: number | null): number | null {
  if (stockTotal === null) return null;
  if (!previous || previous.stockTotal === null || previous.stockLeft === null) return stockTotal;
  return Math.max(0, previous.stockLeft + (stockTotal - previous.stockTotal));
}

const prizeInput = z.object({
  gameId: z.string(),
  prizeId: z.string().nullable().optional(),
  name: z.string().trim().min(1).max(60),
  imageUrl: z.string().min(1).max(2000).nullable().optional(),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).nullable().optional(),
  weight: z.number().int().min(0).max(10_000),
  stockTotal: z.number().int().min(0).max(1_000_000).nullable(),
  isLosing: z.boolean(),
  isActive: z.boolean().default(true),
  order: z.number().int().min(0).max(1000).optional(),
});

export const savePrize = playProcedure("canEdit")
  .route({ method: "POST", path: "/play/games/:gameId/prizes", summary: "Create or update a prize", tags: ["Play"] })
  .input(prizeInput)
  .handler(async ({ input, context, errors }) => {
    const game = await assertGameInOrg(input.gameId, context.org.id);
    if (!game) throw errors.NOT_FOUND({ message: "Jogo não encontrado" });
    const previous = input.prizeId
      ? await prisma.playPrize.findFirst({ where: { id: input.prizeId, gameId: game.id }, select: { id: true, stockTotal: true, stockLeft: true } })
      : null;
    if (input.prizeId && !previous) throw errors.NOT_FOUND({ message: "Prêmio não encontrado" });
    const data = {
      name: input.name,
      imageUrl: input.imageUrl ?? null,
      color: input.color ?? null,
      weight: input.weight,
      stockTotal: input.stockTotal,
      stockLeft: nextStockLeft(previous, input.stockTotal),
      isLosing: input.isLosing,
      isActive: input.isActive,
      ...(input.order !== undefined ? { order: input.order } : {}),
    };
    if (previous) {
      await prisma.playPrize.update({ where: { id: previous.id }, data });
      return { prizeId: previous.id };
    }
    const count = await prisma.playPrize.count({ where: { gameId: game.id } });
    const created = await prisma.playPrize.create({ data: { ...data, gameId: game.id, order: input.order ?? count }, select: { id: true } });
    return { prizeId: created.id };
  });

export const deletePrize = playProcedure("canEdit")
  .route({ method: "DELETE", path: "/play/prizes/:prizeId", summary: "Delete or deactivate a prize", tags: ["Play"] })
  .input(z.object({ prizeId: z.string() }))
  .handler(async ({ input, context, errors }) => {
    const prize = await prisma.playPrize.findFirst({ where: { id: input.prizeId, game: { organizationId: context.org.id } }, select: { id: true, _count: { select: { rounds: true } } } });
    if (!prize) throw errors.NOT_FOUND({ message: "Prêmio não encontrado" });
    // Prêmio com jogadas só desativa: as jogadas antigas continuam apontando para ele.
    if (prize._count.rounds > 0) {
      await prisma.playPrize.update({ where: { id: prize.id }, data: { isActive: false } });
      return { deactivated: true };
    }
    await prisma.playPrize.delete({ where: { id: prize.id } });
    return { deactivated: false };
  });

export const createDevice = playProcedure("canEdit")
  .route({ method: "POST", path: "/play/games/:gameId/devices", summary: "Link a totem device to a game", tags: ["Play"] })
  .input(z.object({ gameId: z.string(), name: z.string().trim().min(1).max(60) }))
  .handler(async ({ input, context, errors }) => {
    const game = await assertGameInOrg(input.gameId, context.org.id);
    if (!game) throw errors.NOT_FOUND({ message: "Jogo não encontrado" });
    const token = newDeviceToken();
    // Atalho da aba Totem: aparelho novo da empresa, liberado só neste jogo (spec 0208).
    const device = await prisma.playDevice.create({
      data: { organizationId: context.org.id, gameId: game.id, name: input.name, tokenHash: sha256(token), games: { create: { gameId: game.id } } },
      select: { id: true },
    });
    // O token sai só agora: no banco fica apenas o hash.
    return { deviceId: device.id, token };
  });

export const revokeDevice = playProcedure("canEdit")
  .route({ method: "POST", path: "/play/devices/:deviceId/revoke", summary: "Revoke a totem device", tags: ["Play"] })
  .input(z.object({ deviceId: z.string() }))
  .handler(async ({ input, context, errors }) => {
    const device = await prisma.playDevice.findFirst({ where: { id: input.deviceId, organizationId: context.org.id }, select: { id: true } });
    if (!device) throw errors.NOT_FOUND({ message: "Aparelho não encontrado" });
    await prisma.playDevice.update({ where: { id: device.id }, data: { revokedAt: new Date() } });
    return { ok: true };
  });

export const rotateDeviceLink = playProcedure("canEdit")
  .route({ method: "POST", path: "/play/devices/:deviceId/rotate", summary: "Issue a new link for a totem device", tags: ["Play"] })
  .input(z.object({ deviceId: z.string() }))
  .handler(async ({ input, context, errors }) => {
    const device = await prisma.playDevice.findFirst({ where: { id: input.deviceId, revokedAt: null, organizationId: context.org.id }, select: { id: true, gameId: true } });
    if (!device) throw errors.NOT_FOUND({ message: "Aparelho não encontrado" });
    // A chave antiga deixa de valer: só o hash fica no banco, então o link anterior não pode ser recuperado.
    const token = newDeviceToken();
    await prisma.playDevice.update({ where: { id: device.id }, data: { tokenHash: sha256(token), pinFailures: 0, pinLockedUntil: null } });
    return { gameId: device.gameId, token };
  });

export const reorderPrizes = playProcedure("canEdit")
  .route({ method: "POST", path: "/play/games/:gameId/prizes/reorder", summary: "Reorder the prizes of a game", tags: ["Play"] })
  .input(z.object({ gameId: z.string(), prizeIds: z.array(z.string()).min(1).max(100) }))
  .handler(async ({ input, context, errors }) => {
    const game = await assertGameInOrg(input.gameId, context.org.id);
    if (!game) throw errors.NOT_FOUND({ message: "Jogo não encontrado" });
    const prizes = await prisma.playPrize.findMany({ where: { gameId: game.id, id: { in: input.prizeIds } }, select: { id: true } });
    if (prizes.length !== input.prizeIds.length) throw errors.BAD_REQUEST({ message: "Prêmio de outro jogo na lista." });
    await prisma.$transaction(input.prizeIds.map((prizeId, index) => prisma.playPrize.update({ where: { id: prizeId }, data: { order: index } })));
    return { ok: true };
  });
