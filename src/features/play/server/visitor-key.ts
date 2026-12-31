import "server-only";
import { DeleteObjectCommand, GetObjectCommand } from "@aws-sdk/client-s3";
import prisma from "@/lib/prisma";
import { S3 } from "@/lib/s3-client";
import { getPublicMediaUrl } from "@/lib/r2-url";
import { parsePlayGameSettings } from "../lib/play-settings";
import { galleryWhere, slideStateOf } from "./photo-gallery";
import { PLAY_PHOTO_RETENTION_DAYS } from "./play-photo";
import { sha256 } from "./play-secrets";

// Visitante do Foto Totem reconhecido pela chave guardada no navegador, por jogo (spec 0216).
// Só o hash da chave fica no banco; sem a chave não há como listar ou mexer nas fotos de ninguém.

export const VISITOR_PHOTOS_PAGE_SIZE = 24;
const DAY_MS = 24 * 60 * 60 * 1000;

export function visitorKeyHashFor(gameId: string, visitorKey: string): string {
  return sha256(`visitor:${gameId}:${visitorKey}`);
}

/** Última jogada desta chave no jogo, com o cadastro para reaproveitar (RF-5). */
export async function findReturningVisitor(gameId: string, visitorKeyHash: string) {
  return prisma.playRound.findFirst({
    where: { gameId, visitorKeyHash },
    orderBy: { createdAt: "desc" },
    select: {
      contactConsent: true,
      imageConsent: true,
      screenConsent: true,
      lead: { select: { name: true, phone: true, email: true } },
    },
  });
}

/** Grava a chave na jogada nova, sem trocar a de uma jogada que já tem dono. */
export async function attachVisitorKey(roundId: string, visitorKeyHash: string): Promise<void> {
  await prisma.playRound.updateMany({ where: { id: roundId, visitorKeyHash: null }, data: { visitorKeyHash } });
}

export async function countVisitorPhotos(gameId: string, visitorKeyHash: string): Promise<number> {
  return prisma.playRound.count({ where: { ...galleryWhere(gameId, {}), visitorKeyHash } });
}

/** "Minhas fotos" (RF-8): só as fotos desta chave, sem nome nem telefone. */
export async function listVisitorPhotos(gameId: string, visitorKeyHash: string, page: number) {
  const where = { ...galleryWhere(gameId, {}), visitorKeyHash };
  const [total, rounds] = await Promise.all([
    prisma.playRound.count({ where }),
    prisma.playRound.findMany({
      where,
      orderBy: { playedAt: "desc" },
      skip: page * VISITOR_PHOTOS_PAGE_SIZE,
      take: VISITOR_PHOTOS_PAGE_SIZE,
      select: { id: true, photoKey: true, playedAt: true, screenConsent: true, screenStatus: true },
    }),
  ]);
  const photos = await Promise.all(
    rounds.map(async (round) => ({
      roundId: round.id,
      playedAt: round.playedAt,
      imageUrl: await getPublicMediaUrl(round.photoKey as string),
      slideState: slideStateOf(round),
      canPutOnSlide: round.screenConsent,
    })),
  );
  return { photos, total, pageSize: VISITOR_PHOTOS_PAGE_SIZE };
}

/**
 * Tirar do slide vale para qualquer foto da chave (também some do telão, RF-10).
 * Pôr de volta só com aceite de tela, pela regra de aprovação do jogo.
 */
export async function setVisitorPhotoSlide(gameId: string, visitorKeyHash: string, roundId: string, isOnSlide: boolean): Promise<boolean> {
  const round = await prisma.playRound.findFirst({
    where: { id: roundId, gameId, visitorKeyHash, photoKey: { not: null } },
    select: { id: true, screenConsent: true, game: { select: { settings: true } } },
  });
  if (!round) return false;
  if (!isOnSlide) {
    await prisma.playRound.update({ where: { id: round.id }, data: { screenStatus: "HIDDEN" } });
    return true;
  }
  if (!round.screenConsent) return false;
  const { moderation } = parsePlayGameSettings(round.game.settings).photo.slideshow;
  await prisma.playRound.update({ where: { id: round.id }, data: { screenStatus: moderation === "APPROVE" ? "PENDING" : "APPROVED" } });
  return true;
}

/** Apagar (RF-11): some do R2, da galeria do dono, do slide e da página da foto. A jogada continua. */
export async function deleteVisitorPhoto(gameId: string, visitorKeyHash: string, roundId: string): Promise<boolean> {
  const round = await prisma.playRound.findFirst({ where: { id: roundId, gameId, visitorKeyHash, photoKey: { not: null } }, select: { id: true, photoKey: true } });
  if (!round?.photoKey) return false;
  const cleared = await prisma.playRound.updateMany({ where: { id: round.id, photoKey: round.photoKey }, data: { photoKey: null, screenStatus: "HIDDEN" } });
  if (cleared.count === 0) return false;
  // Depois de limpar a jogada: se o R2 falhar, a foto já não aparece em lugar nenhum do Órbita.
  await S3.send(new DeleteObjectCommand({ Bucket: process.env.NEXT_PUBLIC_S3_BUCKET_NAME_IMAGES!, Key: round.photoKey })).catch((deleteError: unknown) =>
    console.error("[orbita-play] apagar a foto no R2 falhou", deleteError),
  );
  return true;
}

/** Arquivo da foto pelo próprio Órbita (RF-13), para o celular aceitar salvar ou compartilhar. */
export async function readPlayPhotoFile(roundId: string): Promise<{ body: ReadableStream<Uint8Array>; playedAt: Date } | null> {
  const round = await prisma.playRound.findUnique({ where: { id: roundId }, select: { photoKey: true, playedAt: true } });
  if (!round?.photoKey || !round.playedAt) return null;
  if (Date.now() - round.playedAt.getTime() > PLAY_PHOTO_RETENTION_DAYS * DAY_MS) return null;
  const object = await S3.send(new GetObjectCommand({ Bucket: process.env.NEXT_PUBLIC_S3_BUCKET_NAME_IMAGES!, Key: round.photoKey })).catch(() => null);
  const body = object?.Body?.transformToWebStream();
  return body ? { body, playedAt: round.playedAt } : null;
}
