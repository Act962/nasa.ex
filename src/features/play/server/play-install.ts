import prisma from "@/lib/prisma";
import type { PlayGameTypeValue } from "@/features/play/lib/play-settings";

// Nome e tipo do jogo para instalar o totem com o ícone e o nome do jogo (spec 0204, RF-15).
export async function loadPlayInstallInfo(gameId: string): Promise<{ name: string; type: PlayGameTypeValue } | null> {
  try {
    const game = await prisma.playGame.findUnique({ where: { id: gameId }, select: { name: true, type: true } });
    return game ? { name: game.name, type: game.type as PlayGameTypeValue } : null;
  } catch {
    return null;
  }
}
