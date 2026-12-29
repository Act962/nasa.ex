import "server-only";
import { createHash, createHmac, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

// Senha do admin, token do aparelho e liberação temporária da engrenagem (spec 0204, RS-2 e RS-3).

const PIN_PATTERN = /^\d{4,8}$/;
export const PIN_MAX_FAILURES = 5;
export const PIN_LOCK_MS = 5 * 60 * 1000;
export const ADMIN_UNLOCK_MS = 15 * 60 * 1000;

export function isValidPin(pin: string): boolean {
  return PIN_PATTERN.test(pin);
}

export function hashPin(pin: string): string {
  const salt = randomBytes(16).toString("hex");
  return `${salt}:${scryptSync(pin, salt, 32).toString("hex")}`;
}

export function verifyPin(pin: string, stored: string | null): boolean {
  if (!stored) return false;
  const [salt, hash] = stored.split(":");
  if (!salt || !hash) return false;
  const candidate = scryptSync(pin, salt, 32);
  const expected = Buffer.from(hash, "hex");
  return expected.length === candidate.length && timingSafeEqual(expected, candidate);
}

export function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

export function newDeviceToken(): string {
  return randomBytes(32).toString("base64url");
}

/** Telefone nunca vai cru para a jogada: só o hash, ligado ao jogo. */
export function phoneHashFor(gameId: string, phoneDigits: string): string | null {
  if (phoneDigits.length < 8) return null;
  return sha256(`${gameId}:${phoneDigits}`);
}

function unlockSecret(): string {
  return process.env.BETTER_AUTH_SECRET || "orbita-play-dev-secret";
}

/** Liberação da engrenagem: vale só para aquele jogo e aparelho, por 15 minutos. */
export function signAdminUnlock(gameId: string, deviceId: string, ttlMs = ADMIN_UNLOCK_MS): string {
  const expiresAt = Date.now() + ttlMs;
  const payload = `${gameId}.${deviceId}.${expiresAt}`;
  const signature = createHmac("sha256", unlockSecret()).update(payload).digest("base64url");
  return `${expiresAt}.${signature}`;
}

export function verifyAdminUnlock(token: string, gameId: string, deviceId: string): boolean {
  const [expiresAtText, signature] = token.split(".");
  const expiresAt = Number(expiresAtText);
  if (!signature || !Number.isFinite(expiresAt) || expiresAt < Date.now()) return false;
  const expected = createHmac("sha256", unlockSecret()).update(`${gameId}.${deviceId}.${expiresAt}`).digest("base64url");
  const expectedBuffer = Buffer.from(expected);
  const givenBuffer = Buffer.from(signature);
  return expectedBuffer.length === givenBuffer.length && timingSafeEqual(expectedBuffer, givenBuffer);
}

/** Telão da partida ao vivo: o admin conduz por horas, a senha vale a noite toda (spec 0205). */
export const LIVE_ADMIN_UNLOCK_MS = 6 * 60 * 60 * 1000;

/** Token do jogador da partida ao vivo: só a jogada dele aceita as ações dele (spec 0205, seção 6). */
export function signPlayerToken(roundId: string): string {
  return createHmac("sha256", unlockSecret()).update(`player.${roundId}`).digest("base64url");
}

export function verifyPlayerToken(token: string, roundId: string): boolean {
  const expectedBuffer = Buffer.from(signPlayerToken(roundId));
  const givenBuffer = Buffer.from(token);
  return expectedBuffer.length === givenBuffer.length && timingSafeEqual(expectedBuffer, givenBuffer);
}
