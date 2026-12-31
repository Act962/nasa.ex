import "server-only";
import prisma from "@/lib/prisma";
import { getPublicMediaUrl } from "@/lib/r2-url";
import { parsePlayGameSettings } from "../lib/play-settings";

// Slide do Foto Totem com o totem parado (spec 0213, 3.3): só fotos com o aceite do slide, aprovadas, recentes.

export const SLIDESHOW_MAX_PHOTOS = 30;

/** Situação inicial da foto no slide: aprovada direto, à espera de aprovação, ou nenhuma (sem aceite). */
export async function initialScreenStatus(roundId: string): Promise<"PENDING" | "APPROVED" | null> {
  const round = await prisma.playRound.findUnique({ where: { id: roundId }, select: { screenConsent: true, screenStatus: true, game: { select: { settings: true } } } });
  if (!round?.screenConsent) return null;
  if (round.screenStatus === "PENDING" || round.screenStatus === "APPROVED") return round.screenStatus;
  const { slideshow } = parsePlayGameSettings(round.game.settings).photo;
  return slideshow.moderation === "APPROVE" ? "PENDING" : "APPROVED";
}

/** Fotos do slide: nunca devolve nome, telefone ou lead (seção 5). */
export async function listSlideshowPhotos(gameId: string) {
  const game = await prisma.playGame.findUnique({ where: { id: gameId }, select: { settings: true } });
  if (!game) return [];
  const { slideshow } = parsePlayGameSettings(game.settings).photo;
  if (!slideshow.isEnabled) return [];
  const since = new Date(Date.now() - slideshow.periodHours * 60 * 60 * 1000);
  const rounds = await prisma.playRound.findMany({
    where: { gameId, screenConsent: true, screenStatus: "APPROVED", photoKey: { not: null }, playedAt: { gte: since } },
    orderBy: { playedAt: "desc" },
    take: SLIDESHOW_MAX_PHOTOS,
    select: { id: true, photoKey: true, playedAt: true },
  });
  return Promise.all(rounds.map(async (round) => ({ roundId: round.id, imageUrl: await getPublicMediaUrl(round.photoKey as string), playedAt: round.playedAt })));
}

/** Fotos com aceite que o responsável pode moderar (inclusive as tiradas e as pendentes). */
export async function listModerationPhotos(gameId: string) {
  const game = await prisma.playGame.findUnique({ where: { id: gameId }, select: { settings: true } });
  if (!game) return [];
  const { slideshow } = parsePlayGameSettings(game.settings).photo;
  const since = new Date(Date.now() - slideshow.periodHours * 60 * 60 * 1000);
  const rounds = await prisma.playRound.findMany({
    where: { gameId, screenConsent: true, screenStatus: { not: null }, photoKey: { not: null }, playedAt: { gte: since } },
    orderBy: { playedAt: "desc" },
    take: 60,
    select: { id: true, photoKey: true, playedAt: true, screenStatus: true },
  });
  return Promise.all(rounds.map(async (round) => ({ roundId: round.id, imageUrl: await getPublicMediaUrl(round.photoKey as string), playedAt: round.playedAt, screenStatus: round.screenStatus })));
}

/** Tirar do slide ou aprovar. Só fotos com aceite e do próprio jogo (o chamador confere o jogo). */
export async function setScreenStatus(gameId: string, roundId: string, status: "APPROVED" | "HIDDEN"): Promise<boolean> {
  const updated = await prisma.playRound.updateMany({ where: { id: roundId, gameId, screenConsent: true, photoKey: { not: null } }, data: { screenStatus: status } });
  return updated.count > 0;
}
