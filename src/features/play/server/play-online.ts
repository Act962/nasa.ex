import "server-only";
import { randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import prisma from "@/lib/prisma";
import { Prisma } from "@/generated/prisma/client";
import { clientIpFromHeaders } from "@/lib/rate-limit";
import { normalizeWhatsappPhoneBr } from "@/utils/format-phone";
import { sendOrganizationWhatsAppTemplate } from "@/features/tracking-chat/lib/providers/send-org-document";
import { isOnlineModeOpen, isOnlinePlayGame, parsePlayGameSettings } from "../lib/play-settings";
import { sha256 } from "./play-secrets";

// Modo online (spec 0207): segredo da jogada, limite por conexão, código por WhatsApp e código do prêmio.

const HOUR_MS = 60 * 60 * 1000;
export const ONLINE_CODE_TTL_MS = 10 * 60 * 1000;
export const ONLINE_CODE_MAX_ATTEMPTS = 5;
export const ONLINE_CODE_MAX_SENDS = 3;
export const ONLINE_CODE_RESEND_MS = 30 * 1000;
const PRIZE_CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const PRIZE_CODE_LENGTH = 4;
const PRIZE_CODE_ATTEMPTS = 6;

export class OnlinePlayError extends Error {
  constructor(public readonly reason: "unavailable" | "not_found" | "limit" | "code_required" | "code_invalid" | "code_locked" | "code_unavailable" | "code_wait") {
    super(reason);
  }
}

export function newOnlineAccessToken(): string {
  return randomBytes(24).toString("base64url");
}

/** IP nunca é guardado cru: só o hash com um segredo do servidor (RS-2). */
export function onlineIpHash(headers: Headers): string {
  const secret = process.env.BETTER_AUTH_SECRET ?? "orbita-play";
  return sha256(`${secret}:play-ip:${clientIpFromHeaders(headers)}`);
}

function hashOnlineCode(roundId: string, code: string): string {
  return sha256(`${roundId}:otp:${code}`);
}

function isSameHash(left: string, right: string): boolean {
  const leftBuffer = Buffer.from(left, "hex");
  const rightBuffer = Buffer.from(right, "hex");
  return leftBuffer.length === rightBuffer.length && timingSafeEqual(leftBuffer, rightBuffer);
}

/** Jogo aberto no link? Devolve o jogo e a configuração online, ou lança `unavailable` (CA-1). */
export async function loadOpenOnlineGame(gameId: string) {
  const game = await prisma.playGame.findUnique({
    where: { id: gameId },
    select: { id: true, organizationId: true, type: true, isActive: true, settings: true, formId: true, registrationMode: true, leadTrackingId: true, leadStatusId: true, playLimit: true },
  });
  if (!game || !game.isActive || !isOnlinePlayGame(game.type)) throw new OnlinePlayError("unavailable");
  const online = parsePlayGameSettings(game.settings).online;
  if (!isOnlineModeOpen(online)) throw new OnlinePlayError("unavailable");
  return { game, online };
}

/** Jogadas do mesmo IP na última hora já bateram o limite? (CA-6) */
export async function hasReachedIpLimit(gameId: string, ipHash: string, ipHourlyLimit: number): Promise<boolean> {
  const recent = await prisma.playRound.count({ where: { gameId, channel: "ONLINE", ipHash, createdAt: { gte: new Date(Date.now() - HOUR_MS) } } });
  return recent >= ipHourlyLimit;
}

/** Só o navegador que fez o cadastro mexe na jogada (RS-1, CA-5). */
export async function resolveOnlineRound(gameId: string, roundId: string, accessToken: string) {
  const round = await prisma.playRound.findFirst({
    where: { id: roundId, gameId, channel: "ONLINE" },
    select: { id: true, accessTokenHash: true, claimTokenHash: true, phoneVerifiedAt: true, otpHash: true, otpExpiresAt: true, otpAttempts: true, otpSendCount: true, otpSentAt: true, status: true, lead: { select: { phone: true } } },
  });
  if (!round) throw new OnlinePlayError("not_found");
  const tokenHash = sha256(accessToken);
  if (round.accessTokenHash && isSameHash(round.accessTokenHash, tokenHash)) return { ...round, isClaim: false };
  // Pediu a jogada de um telefone já confirmado: a confirmação do dono não vale para este navegador.
  if (round.claimTokenHash && isSameHash(round.claimTokenHash, tokenHash)) return { ...round, phoneVerifiedAt: null, isClaim: true };
  throw new OnlinePlayError("not_found");
}

/** Com a confirmação ligada, só sorteia telefone confirmado (CA-3). */
export function assertPhoneConfirmed(round: { phoneVerifiedAt: Date | null }, requirePhoneCode: boolean): void {
  if (requirePhoneCode && !round.phoneVerifiedAt) throw new OnlinePlayError("code_required");
}

/** Envia o código de 6 dígitos pelo número oficial do funil, com modelo de Autenticação (Regras da Meta). */
export async function sendOnlinePhoneCode(params: { gameId: string; roundId: string; accessToken: string }): Promise<{ expiresAt: Date; isAlreadyVerified: boolean }> {
  const { game, online } = await loadOpenOnlineGame(params.gameId);
  const round = await resolveOnlineRound(params.gameId, params.roundId, params.accessToken);
  if (!online.requirePhoneCode) throw new OnlinePlayError("code_unavailable");
  if (round.phoneVerifiedAt) return { expiresAt: round.otpExpiresAt ?? new Date(), isAlreadyVerified: true };
  if (!online.codeTemplateName || !online.codeTemplateLanguage || !game.leadTrackingId) throw new OnlinePlayError("code_unavailable");
  if (round.otpSendCount >= ONLINE_CODE_MAX_SENDS) throw new OnlinePlayError("limit");
  if (round.otpSentAt && Date.now() - round.otpSentAt.getTime() < ONLINE_CODE_RESEND_MS) throw new OnlinePlayError("code_wait");
  const phone = normalizeWhatsappPhoneBr(round.lead?.phone ?? "");
  if (!phone) throw new OnlinePlayError("code_unavailable");

  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  const expiresAt = new Date(Date.now() + ONLINE_CODE_TTL_MS);
  // Grava antes de enviar: dois cliques seguidos não geram dois envios fora do limite.
  const reserved = await prisma.playRound.updateMany({
    where: { id: round.id, otpSendCount: { lt: ONLINE_CODE_MAX_SENDS } },
    data: { otpHash: hashOnlineCode(round.id, code), otpExpiresAt: expiresAt, otpAttempts: 0, otpSentAt: new Date(), otpSendCount: { increment: 1 } },
  });
  if (reserved.count === 0) throw new OnlinePlayError("limit");

  const sent = await sendOrganizationWhatsAppTemplate({
    organizationId: game.organizationId,
    phone,
    templateName: online.codeTemplateName,
    languageCode: online.codeTemplateLanguage,
    bodyParameters: [code],
    buttonParameters: [{ index: 0, subType: "url", value: code }],
    senderTrackingId: game.leadTrackingId,
  });
  if (!sent.isSent) {
    console.error("[orbita-play] código online não enviado", sent.reason);
    throw new OnlinePlayError("code_unavailable");
  }
  return { expiresAt, isAlreadyVerified: false };
}

/** Confere o código: 10 minutos, 5 tentativas (CA-4). */
export async function verifyOnlinePhoneCode(params: { gameId: string; roundId: string; accessToken: string; code: string }): Promise<void> {
  await loadOpenOnlineGame(params.gameId);
  const round = await resolveOnlineRound(params.gameId, params.roundId, params.accessToken);
  if (round.phoneVerifiedAt) return;
  if (!round.otpHash || !round.otpExpiresAt) throw new OnlinePlayError("code_invalid");
  if (round.otpAttempts >= ONLINE_CODE_MAX_ATTEMPTS) throw new OnlinePlayError("code_locked");
  if (round.otpExpiresAt < new Date()) throw new OnlinePlayError("code_invalid");
  // Reserva a tentativa antes de conferir: pedidos em paralelo não passam do limite.
  const reserved = await prisma.playRound.updateMany({
    where: { id: round.id, ...(round.isClaim ? { claimTokenHash: round.claimTokenHash } : { phoneVerifiedAt: null }), otpHash: round.otpHash, otpAttempts: { lt: ONLINE_CODE_MAX_ATTEMPTS } },
    data: { otpAttempts: { increment: 1 } },
  });
  if (reserved.count === 0) throw new OnlinePlayError("code_locked");
  const isRight = isSameHash(round.otpHash, hashOnlineCode(round.id, params.code.trim()));
  if (!isRight) throw new OnlinePlayError(round.otpAttempts + 1 >= ONLINE_CODE_MAX_ATTEMPTS ? "code_locked" : "code_invalid");
  // O mesmo código e o mesmo navegador: se outro assumiu a jogada no meio, a confirmação não vale.
  const verified = await prisma.playRound.updateMany({
    where: { id: round.id, otpHash: round.otpHash, ...(round.isClaim ? { claimTokenHash: round.claimTokenHash } : { accessTokenHash: round.accessTokenHash }) },
    data: { phoneVerifiedAt: new Date(), otpHash: null, ...(round.isClaim ? { accessTokenHash: round.claimTokenHash } : {}), claimTokenHash: null },
  });
  if (verified.count === 0) throw new OnlinePlayError("code_invalid");
}

function randomPrizeCode(): string {
  let code = "";
  for (let index = 0; index < PRIZE_CODE_LENGTH; index += 1) code += PRIZE_CODE_ALPHABET[randomInt(0, PRIZE_CODE_ALPHABET.length)];
  return `OP-${code}`;
}

/** Código curto do prêmio, único por jogo (CA-8). Tenta de novo se sortear um código já usado. */
export async function assignPrizeCode(gameId: string, roundId: string): Promise<string | null> {
  for (let attempt = 0; attempt < PRIZE_CODE_ATTEMPTS; attempt += 1) {
    try {
      const prizeCode = randomPrizeCode();
      await prisma.playRound.update({ where: { id: roundId }, data: { prizeCode } });
      return prizeCode;
    } catch (codeError: unknown) {
      if (codeError instanceof Prisma.PrismaClientKnownRequestError && codeError.code === "P2002") continue;
      console.error("[orbita-play] código do prêmio não gravado", codeError);
      return null;
    }
  }
  return null;
}
