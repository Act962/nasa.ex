// Caça-palavras (spec 0204): monta a grade com as palavras do jogo escondidas em linha, coluna ou diagonal.

export type GridCell = { row: number; column: number };
export type PlacedWord = { word: string; cells: GridCell[] };
export type WordSearchGrid = { size: number; letters: string[][]; words: PlacedWord[] };

const DIRECTIONS: [number, number][] = [
  [0, 1],
  [1, 0],
  [1, 1],
  [-1, 1],
];
const ALPHABET = "ABCDEFGHIJLMNOPRSTUVXZ";

/** Maiúsculas, sem acento e só letras: "Prêmio!" vira "PREMIO". */
export function normalizeWord(word: string): string {
  return word
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toUpperCase()
    .replace(/[^A-Z]/g, "");
}

export function buildWordSearchGrid(rawWords: string[], random: () => number = Math.random): WordSearchGrid {
  const words = [...new Set(rawWords.map(normalizeWord).filter((word) => word.length >= 2))].slice(0, 8);
  const longest = Math.max(0, ...words.map((word) => word.length));
  const size = Math.min(12, Math.max(8, longest + 1));
  const letters: string[][] = Array.from({ length: size }, () => Array<string>(size).fill(""));
  const placed: PlacedWord[] = [];

  for (const word of [...words].sort((first, second) => second.length - first.length)) {
    for (let attempt = 0; attempt < 200; attempt += 1) {
      const [rowStep, columnStep] = DIRECTIONS[Math.floor(random() * DIRECTIONS.length)];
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
