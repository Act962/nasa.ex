// Caça-palavras (spec 0204): monta a grade com as palavras do jogo escondidas em linha, coluna ou diagonal.

export type GridCell = { row: number; column: number };
export type PlacedWord = { word: string; cells: GridCell[] };
export type WordSearchGrid = { size: number; letters: string[][]; words: PlacedWord[] };

const HORIZONTAL: [number, number] = [0, 1];
const VERTICAL: [number, number] = [1, 0];
const DIAGONAL_DOWN: [number, number] = [1, 1];
const DIAGONAL_UP: [number, number] = [-1, 1];
const DIRECTIONS: [number, number][] = [HORIZONTAL, VERTICAL, DIAGONAL_DOWN, DIAGONAL_UP];
/** Ao contrário (direita para a esquerda, de baixo para cima): só no nível grande. */
const BACKWARD_DIRECTIONS: [number, number][] = [
  [0, -1],
  [-1, 0],
  [-1, -1],
  [1, -1],
];

export type WordSearchLevel = "SMALL" | "MEDIUM" | "LARGE";

/** Nível de dificuldade: tamanho da grade (linhas = colunas), quantas palavras e quantas letras cada uma pode ter. */
export const WORD_SEARCH_LEVELS: Record<WordSearchLevel, { label: string; size: number; maxWords: number; maxLetters: number; hasBackward: boolean }> = {
  SMALL: { label: "Pequeno", size: 8, maxWords: 5, maxLetters: 7, hasBackward: false },
  MEDIUM: { label: "Médio", size: 10, maxWords: 8, maxLetters: 9, hasBackward: false },
  LARGE: { label: "Grande", size: 14, maxWords: 12, maxLetters: 13, hasBackward: true },
};
/** Cada palavra tenta primeiro uma direção desta ordem: a grade sempre mistura diagonais, linhas e colunas. */
const PREFERRED_ORDER: [number, number][] = [DIAGONAL_DOWN, HORIZONTAL, DIAGONAL_UP, VERTICAL];
const PREFERRED_ATTEMPTS = 150;
const TOTAL_ATTEMPTS = 300;
const ALPHABET = "ABCDEFGHIJLMNOPRSTUVXZ";

/** Maiúsculas, sem acento e só letras: "Prêmio!" vira "PREMIO". */
export function normalizeWord(word: string): string {
  return word
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toUpperCase()
    .replace(/[^A-Z]/g, "");
}

const PLACEMENT_RETRIES = 6;

/** Palavras que entram no nível: sem acento, de 2 letras até o máximo do nível, no máximo `maxWords`. */
export function wordsForLevel(rawWords: string[], level: WordSearchLevel): string[] {
  const { maxWords, maxLetters } = WORD_SEARCH_LEVELS[level];
  return [...new Set(rawWords.map(normalizeWord).filter((word) => word.length >= 2 && word.length <= maxLetters))].slice(0, maxWords);
}

/** Nível de um jogo salvo antes de existirem níveis: Médio, ou Grande se alguma palavra não cabe no Médio. */
export function levelThatFits(rawWords: string[]): WordSearchLevel {
  return rawWords.some((word) => normalizeWord(word).length > WORD_SEARCH_LEVELS.MEDIUM.maxLetters) ? "LARGE" : "MEDIUM";
}

export function buildWordSearchGrid(rawWords: string[], level: WordSearchLevel = "MEDIUM", random: () => number = Math.random): WordSearchGrid {
  const words = wordsForLevel(rawWords, level);
  const { size, hasBackward } = WORD_SEARCH_LEVELS[level];
  // A grade tem o tamanho fixo do nível: se alguma palavra não coube, sorteia de novo algumas vezes e fica com a melhor.
  let best = placeWords(words, size, hasBackward, random);
  for (let retry = 0; retry < PLACEMENT_RETRIES && best.words.length < words.length; retry += 1) {
    const candidate = placeWords(words, size, hasBackward, random);
    if (candidate.words.length > best.words.length) best = candidate;
  }
  return best;
}

function placeWords(words: string[], size: number, hasBackward: boolean, random: () => number): WordSearchGrid {
  const directions = hasBackward ? [...DIRECTIONS, ...BACKWARD_DIRECTIONS] : DIRECTIONS;
  const letters: string[][] = Array.from({ length: size }, () => Array<string>(size).fill(""));
  const placed: PlacedWord[] = [];

  const sortedWords = [...words].sort((first, second) => second.length - first.length);
  for (const [wordIndex, word] of sortedWords.entries()) {
    const preferred = PREFERRED_ORDER[wordIndex % PREFERRED_ORDER.length];
    for (let attempt = 0; attempt < TOTAL_ATTEMPTS; attempt += 1) {
      // Primeiro insiste na direção da vez (assim sempre há diagonal); se não couber, aceita qualquer uma.
      const randomDirection = directions[Math.floor(random() * directions.length)];
      // No grande, metade das vezes a direção da vez sai ao contrário.
      const preferredDirection: [number, number] = hasBackward && random() < 0.5 ? [-preferred[0], -preferred[1]] : preferred;
      const [rowStep, columnStep] = attempt < PREFERRED_ATTEMPTS ? preferredDirection : randomDirection;
      const row = Math.floor(random() * size);
      const column = Math.floor(random() * size);
      const cells = Array.from(word, (_, index) => ({ row: row + rowStep * index, column: column + columnStep * index }));
      const fits = cells.every(
        (cell, index) => cell.row >= 0 && cell.row < size && cell.column >= 0 && cell.column < size && (letters[cell.row][cell.column] === "" || letters[cell.row][cell.column] === word[index]),
      );
      if (!fits) continue;
      cells.forEach((cell, index) => (letters[cell.row][cell.column] = word[index]));
      placed.push({ word, cells });
      break;
    }
  }

  for (const line of letters) for (let column = 0; column < size; column += 1) if (!line[column]) line[column] = ALPHABET[Math.floor(random() * ALPHABET.length)];
  return { size, letters, words: placed };
}

/** Células em linha reta entre duas pontas (linha, coluna ou diagonal); vazio se não for reta. */
export function cellsBetween(start: GridCell, end: GridCell): GridCell[] {
  const rowDelta = end.row - start.row;
  const columnDelta = end.column - start.column;
  const isStraight = rowDelta === 0 || columnDelta === 0 || Math.abs(rowDelta) === Math.abs(columnDelta);
  if (!isStraight) return [];
  const steps = Math.max(Math.abs(rowDelta), Math.abs(columnDelta));
  const rowStep = Math.sign(rowDelta);
  const columnStep = Math.sign(columnDelta);
  return Array.from({ length: steps + 1 }, (_, index) => ({ row: start.row + rowStep * index, column: start.column + columnStep * index }));
}

/** Qual palavra (ainda não achada) essa seleção forma, lida em qualquer sentido. */
export function matchWord(grid: WordSearchGrid, cells: GridCell[], foundWords: string[]): string | null {
  if (cells.length < 2) return null;
  const sameCells = (first: GridCell[], second: GridCell[]) => first.length === second.length && first.every((cell, index) => cell.row === second[index].row && cell.column === second[index].column);
  const match = grid.words.find((placed) => !foundWords.includes(placed.word) && (sameCells(placed.cells, cells) || sameCells(placed.cells, [...cells].reverse())));
  return match?.word ?? null;
}
