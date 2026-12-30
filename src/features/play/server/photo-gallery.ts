import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import prisma from "@/lib/prisma";
import { getPublicMediaUrl } from "@/lib/r2-url";
import { PLAY_PHOTO_RETENTION_DAYS, playPhotoPagePath } from "./play-photo";

// Galeria das fotos do Foto Totem no painel (spec 0215, RF-1 a RF-6). O chamador já conferiu jogo e empresa.

export const PHOTO_GALLERY_PAGE_SIZE = 24;
export const PHOTO_ZIP_MAX = 200;
const DAY_MS = 24 * 60 * 60 * 1000;

export const PHOTO_SLIDE_FILTERS = ["ALL", "ON", "PENDING", "OFF", "NO_CONSENT"] as const;
export type PhotoSlideFilter = (typeof PHOTO_SLIDE_FILTERS)[number];
export type PhotoSlideState = Exclude<PhotoSlideFilter, "ALL">;

export type PhotoGalleryFilter = { day?: string | null; slide?: PhotoSlideFilter };

function slideWhere(slide: PhotoSlideFilter | undefined): Prisma.PlayRoundWhereInput {
  switch (slide) {
    case "ON":
      return { screenConsent: true, screenStatus: "APPROVED" };
    case "PENDING":
      return { screenConsent: true, screenStatus: "PENDING" };
    case "OFF":
      return { screenConsent: true, OR: [{ screenStatus: "HIDDEN" }, { screenStatus: null }] };
    case "NO_CONSENT":
      return { screenConsent: false };
    default:
      return {};
  }
}

/** Dia no fuso de Brasília (o painel mostra a data local do evento). */
function dayRange(day: string): { gte: Date; lt: Date } | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  const start = new Date(`${day}T00:00:00-03:00`);
  if (Number.isNaN(start.getTime())) return null;
  return { gte: start, lt: new Date(start.getTime() + DAY_MS) };
}

export function galleryWhere(gameId: string, filter: PhotoGalleryFilter): Prisma.PlayRoundWhereInput {
  const retentionStart = new Date(Date.now() - PLAY_PHOTO_RETENTION_DAYS * DAY_MS);
  const range = filter.day ? dayRange(filter.day) : null;
  return {
    gameId,
    photoKey: { not: null },
    playedAt: range ? { gte: range.gte > retentionStart ? range.gte : retentionStart, lt: range.lt } : { gte: retentionStart },
    ...slideWhere(filter.slide),
  };
}

export function slideStateOf(round: { screenConsent: boolean; screenStatus: string | null }): PhotoSlideState {
  if (!round.screenConsent) return "NO_CONSENT";
  if (round.screenStatus === "APPROVED") return "ON";
  if (round.screenStatus === "PENDING") return "PENDING";
  return "OFF";
}

export async function listGalleryPhotos(gameId: string, filter: PhotoGalleryFilter, page: number) {
  const where = galleryWhere(gameId, filter);
  const [total, rounds] = await Promise.all([
    prisma.playRound.count({ where }),
    prisma.playRound.findMany({
      where,
      orderBy: { playedAt: "desc" },
      skip: page * PHOTO_GALLERY_PAGE_SIZE,
      take: PHOTO_GALLERY_PAGE_SIZE,
      select: { id: true, photoKey: true, playedAt: true, screenConsent: true, screenStatus: true, lead: { select: { id: true, name: true } } },
    }),
  ]);
  const photos = await Promise.all(
    rounds.map(async (round) => ({
      roundId: round.id,
      playedAt: round.playedAt,
      imageUrl: await getPublicMediaUrl(round.photoKey as string),
      photoPagePath: playPhotoPagePath(round.id),
      slideState: slideStateOf(round),
      lead: round.lead,
    })),
  );
  return { photos, total, pageSize: PHOTO_GALLERY_PAGE_SIZE };
}
