import type { WordSearchGrid } from "./word-search-grid";
import { decodePuzzleProgress } from "./puzzle-cut";

// Andamento salvo de cada jogo (spec 0210). Usado pelo totem, pelo link online e pelo servidor para validar.

export type QuizSavedAnswer = { questionId: string; optionIndex: number | null; elapsedMs: number };

export type MemoryProgress = { v: 1; kind: "MEMORY"; deck: number[]; matched: number[]; moves: number; elapsedSeconds: number };
export type WordSearchProgress = { v: 1; kind: "WORD_SEARCH"; grid: WordSearchGrid; found: string[]; elapsedSeconds?: number };
/** `openIndex`: pergunta que estava na tela; ao voltar, conta como não respondida (RF-3). */
export type QuizProgress = { v: 1; kind: "QUIZ"; answers: QuizSavedAnswer[]; openIndex: number | null };

export const RESUMABLE_GAME_TYPES = new Set(["PUZZLE", "MEMORY", "WORD_SEARCH", "QUIZ"]);

function parseObject(raw: unknown): Record<string, unknown> | null {
  try {
    const parsed = typeof raw === "string" ? JSON.parse(raw) : raw;
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

const isSmallIntArray = (value: unknown, maxLength: number) =>
  Array.isArray(value) && value.length <= maxLength && value.every((item) => Number.isInteger(item) && item >= 0 && item < 100);

export function decodeMemoryProgress(raw: unknown): MemoryProgress | null {
  const parsed = parseObject(raw);
  if (!parsed || parsed.v !== 1 || parsed.kind !== "MEMORY") return null;
  if (!isSmallIntArray(parsed.deck, 40) || !isSmallIntArray(parsed.matched, 20)) return null;
  return { v: 1, kind: "MEMORY", deck: parsed.deck as number[], matched: parsed.matched as number[], moves: Number(parsed.moves) || 0, elapsedSeconds: Number(parsed.elapsedSeconds) || 0 };
}

export function decodeWordSearchProgress(raw: unknown): WordSearchProgress | null {
  const parsed = parseObject(raw);
  if (!parsed || parsed.v !== 1 || parsed.kind !== "WORD_SEARCH") return null;
  const grid = parsed.grid as WordSearchGrid | undefined;
  const isGridValid =
    !!grid &&
    Number.isInteger(grid.size) &&
    grid.size > 0 &&
    grid.size <= 20 &&
    Array.isArray(grid.letters) &&
    grid.letters.length === grid.size &&
    Array.isArray(grid.words) &&
    grid.words.length <= 20;
  if (!isGridValid || !Array.isArray(parsed.found) || !parsed.found.every((word) => typeof word === "string")) return null;
  return { v: 1, kind: "WORD_SEARCH", grid, found: parsed.found as string[], elapsedSeconds: Math.max(0, Number(parsed.elapsedSeconds) || 0) };
}

export function decodeQuizProgress(raw: unknown): QuizProgress | null {
  const parsed = parseObject(raw);
  if (!parsed || parsed.v !== 1 || parsed.kind !== "QUIZ" || !Array.isArray(parsed.answers) || parsed.answers.length > 50) return null;
  const answers = (parsed.answers as Record<string, unknown>[]).map((answer) => ({
    questionId: String(answer?.questionId ?? ""),
    optionIndex: Number.isInteger(answer?.optionIndex) ? Number(answer.optionIndex) : null,
    elapsedMs: Math.max(0, Number(answer?.elapsedMs) || 0),
  }));
  const openIndex = Number.isInteger(parsed.openIndex) ? Number(parsed.openIndex) : null;
  return { v: 1, kind: "QUIZ", answers, openIndex };
}

/** O servidor só grava andamento no formato do tipo da jogada. */
export function isValidGameProgress(gameType: string, raw: unknown): boolean {
  if (gameType === "PUZZLE") return decodePuzzleProgress(raw) !== null;
  if (gameType === "MEMORY") return decodeMemoryProgress(raw) !== null;
  if (gameType === "WORD_SEARCH") return decodeWordSearchProgress(raw) !== null;
  if (gameType === "QUIZ") return decodeQuizProgress(raw) !== null;
  return false;
}
