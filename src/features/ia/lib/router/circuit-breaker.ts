import "server-only";

import { isAvailabilityError } from "./run-with-fallback";

/**
 * Circuit breaker por IA e origem de chave (spec 0154, RF-8 e D-4).
 *
 * Fica na memória do processo de propósito: cada instância se protege das falhas que ela mesma vê,
 * sem pôr uma escrita no banco no caminho de toda chamada de IA justamente quando o sistema está mal.
 */

const FAILURE_THRESHOLD = 3;
const FAILURE_WINDOW_MS = 60_000;
const BASE_COOLDOWN_MS = 60_000;
const MAX_COOLDOWN_MS = 10 * 60_000;
const PLATFORM_SCOPE = "platform";

export interface BreakerScope {
  /** Nulo = chave da plataforma; preenchido = chave própria daquela empresa. */
  organizationId: string | null;
  provider: string;
}

export type BreakerStatus = "closed" | "open" | "half-open";

export interface BreakerSnapshot {
  status: BreakerStatus;
  openUntil: string | null;
  recentFailures: number;
  lastFailureMessage: string | null;
}

interface BreakerState {
  failureTimestamps: number[];
  openUntil: number | null;
  cooldownMs: number;
  lastFailureMessage: string | null;
}

const statesByScope = new Map<string, BreakerState>();

function toScopeKey(scope: BreakerScope): string {
  return `${scope.organizationId ?? PLATFORM_SCOPE}:${scope.provider}`;
}

function statusOf(state: BreakerState | undefined, now: number): BreakerStatus {
  if (!state?.openUntil) return "closed";
  return now < state.openUntil ? "open" : "half-open";
}

/** Aberto = pular esta IA. Passado o tempo de espera vira "testando" e deixa as chamadas passarem. */
export function isCircuitOpen(scope: BreakerScope): boolean {
  return statusOf(statesByScope.get(toScopeKey(scope)), Date.now()) === "open";
}

/** Sucesso no "testando" fecha o breaker; no fechado apenas zera a contagem. */
export function recordAiSuccess(scope: BreakerScope): void {
  statesByScope.delete(toScopeKey(scope));
}

export function recordAiFailure(scope: BreakerScope, error: unknown): void {
  if (!isBreakerFailure(error)) return;
  const now = Date.now();
  const scopeKey = toScopeKey(scope);
  const state = statesByScope.get(scopeKey) ?? { failureTimestamps: [], openUntil: null, cooldownMs: BASE_COOLDOWN_MS, lastFailureMessage: null };
  state.lastFailureMessage = errorMessageOf(error).slice(0, 200);
  const status = statusOf(state, now);

  if (status === "half-open") {
    // A tentativa de teste falhou: reabre com espera dobrada.
    state.cooldownMs = Math.min(state.cooldownMs * 2, MAX_COOLDOWN_MS);
    state.openUntil = now + state.cooldownMs;
    state.failureTimestamps = [];
  } else if (status === "closed") {
    state.failureTimestamps = [...state.failureTimestamps.filter((timestamp) => now - timestamp < FAILURE_WINDOW_MS), now];
    if (state.failureTimestamps.length >= FAILURE_THRESHOLD) {
      state.openUntil = now + state.cooldownMs;
      state.failureTimestamps = [];
      console.warn(`[ia/circuit-breaker] ${scopeKey} aberto por ${Math.round(state.cooldownMs / 1000)} s: ${state.lastFailureMessage}`);
    }
  }
  statesByScope.set(scopeKey, state);
}

export function getCircuitSnapshot(scope: BreakerScope): BreakerSnapshot {
  const now = Date.now();
  const state = statesByScope.get(toScopeKey(scope));
  const status = statusOf(state, now);
  return {
    status,
    openUntil: status === "open" && state?.openUntil ? new Date(state.openUntil).toISOString() : null,
    recentFailures: state?.failureTimestamps.filter((timestamp) => now - timestamp < FAILURE_WINDOW_MS).length ?? 0,
    lastFailureMessage: state?.lastFailureMessage ?? null,
  };
}

export function resetCircuit(scope: BreakerScope): void {
  statesByScope.delete(toScopeKey(scope));
}

function errorMessageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function statusCodeOf(error: unknown): number | null {
  if (!error || typeof error !== "object") return null;
  const candidate = error as { statusCode?: unknown; status?: unknown; lastError?: unknown };
  if (typeof candidate.statusCode === "number") return candidate.statusCode;
  if (typeof candidate.status === "number") return candidate.status;
  // `RetryError` do AI SDK guarda o erro original em `lastError`.
  if (candidate.lastError) return statusCodeOf(candidate.lastError);
  return null;
}

const KEY_OR_CREDIT_PATTERNS = ["invalid api key", "invalid x-api-key", "incorrect api key", "authentication", "credit balance", "insufficient_quota", "billing"];

/** Falha da IA, não do pedido (D-7): indisponível, limite, crédito, timeout, 5xx e chave inválida. */
export function isBreakerFailure(error: unknown): boolean {
  if (isAvailabilityError(error)) return true;
  const statusCode = statusCodeOf(error);
  if (statusCode !== null && (statusCode === 401 || statusCode === 403 || statusCode === 408 || statusCode === 429 || statusCode >= 500)) return true;
  const message = errorMessageOf(error).toLowerCase();
  return KEY_OR_CREDIT_PATTERNS.some((pattern) => message.includes(pattern));
}
