// Cartela e conferência do Bingo (spec 0205, RF-6 e RF-7). Funções puras: rodam no servidor e no script de conferência.

export const BINGO_COLUMNS = ["B", "I", "N", "G", "O"] as const;
export const BINGO_MAX_NUMBER = 75;
/** Centro da cartela: casa livre, sempre marcada. */
export const BINGO_FREE_CELL = 0;

export type BingoCard = number[][];
export type BingoWinRule = "line" | "corners" | "full";

type RandomSource = () => number;

/** Linha × coluna, 5×5. Coluna B 1–15, I 16–30, N 31–45 (centro livre), G 46–60, O 61–75. */
export function generateBingoCard(random: RandomSource = Math.random): BingoCard {
  const columns = BINGO_COLUMNS.map((_letter, columnIndex) => {
    const first = columnIndex * 15 + 1;
    const pool = Array.from({ length: 15 }, (_unused, offset) => first + offset);
    for (let index = pool.length - 1; index > 0; index -= 1) {
      const swapIndex = Math.floor(random() * (index + 1));
      [pool[index], pool[swapIndex]] = [pool[swapIndex], pool[index]];
    }
    return pool.slice(0, 5).sort((left, right) => left - right);
  });
  return Array.from({ length: 5 }, (_unused, rowIndex) =>
    columns.map((column, columnIndex) => (rowIndex === 2 && columnIndex === 2 ? BINGO_FREE_CELL : column[rowIndex])),
  );
}

export function bingoLetterFor(number: number): string {
  return BINGO_COLUMNS[Math.min(4, Math.floor((number - 1) / 15))];
}

/** Próximo número que ainda não saiu, ou null se já saíram todos. */
export function drawNextBingoNumber(drawn: number[], random: RandomSource = Math.random): number | null {
  const drawnSet = new Set(drawn);
  const remaining = Array.from({ length: BINGO_MAX_NUMBER }, (_unused, index) => index + 1).filter((number) => !drawnSet.has(number));
  if (remaining.length === 0) return null;
  return remaining[Math.floor(random() * remaining.length)];
}

/**
 * Casas que contam: a livre e os números sorteados. Na marcação manual, só o que a pessoa marcou
 * E já saiu (marcar número que não saiu não vale).
 */
export function bingoHitCells(card: BingoCard, drawn: number[], marked: number[] | null): boolean[][] {
  const drawnSet = new Set(drawn);
  const markedSet = marked ? new Set(marked) : null;
  return card.map((row) =>
    row.map((cell) => cell === BINGO_FREE_CELL || (drawnSet.has(cell) && (!markedSet || markedSet.has(cell)))),
  );
}

export function hasBingo(card: BingoCard, drawn: number[], marked: number[] | null, rule: BingoWinRule): boolean {
  const hits = bingoHitCells(card, drawn, marked);
  if (rule === "full") return hits.every((row) => row.every(Boolean));
  if (rule === "corners") return hits[0][0] && hits[0][4] && hits[4][0] && hits[4][4];
  const rows = hits.some((row) => row.every(Boolean));
  const columns = [0, 1, 2, 3, 4].some((columnIndex) => hits.every((row) => row[columnIndex]));
  const mainDiagonal = [0, 1, 2, 3, 4].every((index) => hits[index][index]);
  const otherDiagonal = [0, 1, 2, 3, 4].every((index) => hits[index][4 - index]);
  return rows || columns || mainDiagonal || otherDiagonal;
}

export function isValidBingoCard(value: unknown): value is BingoCard {
  return Array.isArray(value) && value.length === 5 && value.every((row) => Array.isArray(row) && row.length === 5 && row.every((cell) => Number.isInteger(cell)));
}
