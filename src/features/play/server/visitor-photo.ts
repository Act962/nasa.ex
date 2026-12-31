import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import prisma from "@/lib/prisma";
import { getPublicMediaUrl } from "@/lib/r2-url";
import { parsePlayGameSettings, photoShowsOn } from "../lib/play-settings";
import { playPhotoPagePath } from "./play-photo";

// Foto Totem com o celular do visitante (spec 0211, seções 3.2 e 5).
// O QR do telão leva um código que muda a cada 2 minutos: só quem está diante do totem manda foto para ele.

export const VISITOR_CODE_WINDOW_MS = 2 * 60 * 1000;
/** Wi-Fi de evento: muita gente atrás do mesmo IP. O limite por conexão é bem mais alto que o do link online:
 * aqui só entra quem leu o QR do telão, que muda a cada 2 minutos. */
export const VISITOR_IP_HOURLY_LIMIT = 1000;
const SCREEN_LOOKBACK_MS = 10 * 60 * 1000;
const SCREEN_BATCH = 10;

export class VisitorPhotoError extends Error {
  constructor(public readonly reason: "expired" | "unavailable") {
    super(reason);
  }
}

function codeSecret(): string {
  return process.env.BETTER_AUTH_SECRET || "orbita-play-dev-secret";
}

function codeFor(deviceId: string, gameId: string, window: number): string {
  return createHmac("sha256", codeSecret()).update(`visitor-photo:${deviceId}:${gameId}:${window}`).digest("base64url").slice(0, 12);
}

/** Passe do QR: aparelho + código da janela atual. Vale a janela atual e a anterior. */
export function currentVisitorPass(deviceId: string, gameId: string): { pass: string; expiresAt: Date } {
  const window = Math.floor(Date.now() / VISITOR_CODE_WINDOW_MS);
  return { pass: `${deviceId}.${codeFor(deviceId, gameId, window)}`, expiresAt: new Date((window + 1) * VISITOR_CODE_WINDOW_MS) };
}

function deviceFromPass(gameId: string, pass: string): string | null {
  const [deviceId, code] = pass.split(".");
  if (!deviceId || !code) return null;
  const window = Math.floor(Date.now() / VISITOR_CODE_WINDOW_MS);
  const given = Buffer.from(code);
  for (const candidate of [window, window - 1]) {
    const expected = Buffer.from(codeFor(deviceId, gameId, candidate));
    if (expected.length === given.length && timingSafeEqual(expected, given)) return deviceId;
  }
  return null;
}

const visitorGameSelect = {
  id: true,
  name: true,
  organizationId: true,
  type: true,
  isActive: true,
  settings: true,
  formId: true,
  registrationMode: true,
  leadTrackingId: true,
  leadStatusId: true,
  playLimit: true,
} as const;

/** Jogo Foto Totem em "Celular do visitante", liberado num aparelho ativo da mesma empresa, com passe válido. */
export async function loadVisitorPhotoGame(gameId: string, pass: string) {
  const deviceId = deviceFromPass(gameId, pass);
  if (!deviceId) throw new VisitorPhotoError("expired");
  const link = await prisma.playDeviceGame.findUnique({
    where: { deviceId_gameId: { deviceId, gameId } },
    select: { device: { select: { id: true, organizationId: true, revokedAt: true } }, game: { select: visitorGameSelect } },
  });
  if (!link || link.device.revokedAt || link.device.organizationId !== link.game.organizationId) throw new VisitorPhotoError("unavailable");
  const settings = parsePlayGameSettings(link.game.settings);
  if (!link.game.isActive || link.game.type !== "PHOTO" || settings.photo.cameraSource !== "VISITOR_PHONE") throw new VisitorPhotoError("unavailable");
  return { game: link.game, deviceId, settings };
}

/**
 * Fotos dos visitantes para o telão deste aparelho, a partir de `since`. Só com aceite de imagem (CA-7)
 * e sem dado pessoal nenhum (CA-5): id da jogada, link da imagem e, se o QR for no telão, a página da foto.
 */
export async function listScreenPhotos(params: { deviceId: string; gameId: string; since: Date; showDownloadQr: boolean }) {
  const floor = new Date(Date.now() - SCREEN_LOOKBACK_MS);
  const rounds = await prisma.playRound.findMany({
    where: {
      gameId: params.gameId,
      deviceId: params.deviceId,
      channel: "ONLINE",
      // Aceite de imagem do cadastro, ou o aceite de tela de quem tirou sem cadastro (spec 0215, RF-9).
      // Foto tirada do slide pelo dono não aparece, e a de quem só aceitou a tela respeita a aprovação.
      OR: [
        { imageConsent: true, OR: [{ screenStatus: null }, { screenStatus: { not: "HIDDEN" } }] },
        { screenConsent: true, screenStatus: "APPROVED" },
      ],
      photoKey: { not: null },
      playedAt: { gt: params.since > floor ? params.since : floor },
    },
    orderBy: { playedAt: "asc" },
    take: SCREEN_BATCH,
    select: { id: true, photoKey: true, playedAt: true },
  });
  return Promise.all(
    rounds.map(async (round) => ({
      roundId: round.id,
      playedAt: round.playedAt,
      imageUrl: await getPublicMediaUrl(round.photoKey as string),
      photoPagePath: params.showDownloadQr ? playPhotoPagePath(round.id) : null,
    })),
  );
}

export async function isApprovedForScreen(roundId: string): Promise<boolean> {
  return (await prisma.playRound.count({ where: { id: roundId, screenConsent: true, screenStatus: "APPROVED" } })) > 0;
}

export function screenShowsPhotos(settings: ReturnType<typeof parsePlayGameSettings>): boolean {
  return photoShowsOn(settings.photo.showResultOn, "SCREEN");
}
