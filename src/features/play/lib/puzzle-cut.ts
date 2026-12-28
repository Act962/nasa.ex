// Corte do quebra-cabeça de verdade (spec 0209): grade, encaixes e progresso salvo.
// Função pura, usada no navegador (desenho) e no servidor (conferir o fim).

export const PUZZLE_PIECE_OPTIONS = [9, 18, 50, 100, 250, 500, 1000, 2000] as const;
export type PuzzlePieceCount = (typeof PUZZLE_PIECE_OPTIONS)[number];
export const PUZZLE_TOTEM_MAX_PIECES = 250;

/** Altura da orelha em relação ao menor lado da célula. */
export const PUZZLE_TAB_RATIO = 0.28;

export type PuzzleGrid = { cols: number; rows: number };

/** Linhas e colunas que seguem o formato da foto, com o total mais perto do pedido. */
export function puzzleGridFor(pieces: number, imageAspect: number): PuzzleGrid {
  const aspect = Number.isFinite(imageAspect) && imageAspect > 0 ? imageAspect : 1;
  let best: PuzzleGrid = { cols: 3, rows: 3 };
  let bestScore = Number.POSITIVE_INFINITY;
  for (let cols = 2; cols <= 80; cols += 1) {
    for (const rows of [Math.floor(pieces / cols), Math.ceil(pieces / cols)]) {
      if (rows < 2 || rows > 80) continue;
      const cellAspect = aspect / cols / (1 / rows);
      const countError = Math.abs(cols * rows - pieces) / pieces;
      const shapeError = Math.abs(Math.log(cellAspect));
      const score = countError * 3 + shapeError;
      if (score < bestScore) {
        bestScore = score;
        best = { cols, rows };
      }
    }
  }
  return best;
}

/** Gerador pseudoaleatório com semente (mulberry32): a mesma semente dá as mesmas peças. */
export function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

/** Um encaixe: para que lado a orelha sai (+1 ou -1) e um leve deslocamento do centro. */
export type PuzzleEdge = { sign: 1 | -1; shift: number };

export type PuzzleEdges = {
  /** horizontal[row][col]: borda entre a linha `row` e a `row + 1`, na coluna `col`. Sinal +1 = orelha para baixo. */
  horizontal: PuzzleEdge[][];
  /** vertical[row][col]: borda entre a coluna `col` e a `col + 1`, na linha `row`. Sinal +1 = orelha para a direita. */
  vertical: PuzzleEdge[][];
};

export function puzzleEdgesFor(seed: number, grid: PuzzleGrid): PuzzleEdges {
  const random = seededRandom(seed);
  const edge = (): PuzzleEdge => ({ sign: random() < 0.5 ? 1 : -1, shift: (random() - 0.5) * 0.12 });
  const horizontal = Array.from({ length: grid.rows - 1 }, () => Array.from({ length: grid.cols }, edge));
  const vertical = Array.from({ length: grid.rows }, () => Array.from({ length: grid.cols - 1 }, edge));
  return { horizontal, vertical };
}

type Point = { x: number; y: number };
type Segment = [Point, Point, Point, Point];

// Forma clássica da orelha em coordenadas da borda: t ao longo (0..1), n para fora (altura 1).
const TAB_SHAPE: [number, number][][] = [
  [[0, 0], [0.3, 0], [0.42, 0.02], [0.4, 0.1]],
  [[0.4, 0.1], [0.38, 0.2], [0.26, 0.3], [0.5, 0.3]],
  [[0.5, 0.3], [0.74, 0.3], [0.62, 0.2], [0.6, 0.1]],
  [[0.6, 0.1], [0.58, 0.02], [0.7, 0], [1, 0]],
];

/** Curva de uma borda de `from` a `to`, com a orelha deslocada por `normal` (já com sinal e tamanho). */
function edgeSegments(from: Point, to: Point, normal: Point, edge: PuzzleEdge | null): Segment[] {
  if (!edge) return [[from, from, to, to]];
  const along = (t: number, n: number): Point => {
    const shifted = Math.min(Math.max(t + (t > 0 && t < 1 ? edge.shift : 0), 0), 1);
    return {
      x: from.x + (to.x - from.x) * shifted + normal.x * n * edge.sign,
      y: from.y + (to.y - from.y) * shifted + normal.y * n * edge.sign,
    };
  };
  return TAB_SHAPE.map((segment) => segment.map(([t, n]) => along(t, n / 0.3)) as Segment);
}

function reversed(segments: Segment[]): Segment[] {
  return [...segments].reverse().map(([start, control1, control2, end]) => [end, control2, control1, start] as Segment);
}

/**
 * Contorno da peça (col, row) em coordenadas locais com o centro da célula em (0, 0).
 * As duas peças de uma borda usam a mesma curva (uma em cada sentido), por isso encaixam sem fresta.
 */
export function puzzlePieceSegments(col: number, row: number, grid: PuzzleGrid, edges: PuzzleEdges, cellWidth: number, cellHeight: number): Segment[] {
  const tab = Math.min(cellWidth, cellHeight) * PUZZLE_TAB_RATIO;
  const left = -cellWidth / 2;
  const right = cellWidth / 2;
  const top = -cellHeight / 2;
  const bottom = cellHeight / 2;
  const topEdge = row > 0 ? edges.horizontal[row - 1][col] : null;
  const bottomEdge = row < grid.rows - 1 ? edges.horizontal[row][col] : null;
  const leftEdge = col > 0 ? edges.vertical[row][col - 1] : null;
  const rightEdge = col < grid.cols - 1 ? edges.vertical[row][col] : null;
  // Cada borda é gerada sempre no mesmo sentido (esquerda→direita, cima→baixo) e com a normal global.
  const down = { x: 0, y: tab };
  const toRight = { x: tab, y: 0 };
  return [
    ...edgeSegments({ x: left, y: top }, { x: right, y: top }, down, topEdge),
    ...edgeSegments({ x: right, y: top }, { x: right, y: bottom }, toRight, rightEdge),
    ...reversed(edgeSegments({ x: left, y: bottom }, { x: right, y: bottom }, down, bottomEdge)),
    ...reversed(edgeSegments({ x: left, y: top }, { x: left, y: bottom }, toRight, leftEdge)),
  ];
}

export function segmentsToPath(segments: Segment[]): string {
  const round = (value: number) => Math.round(value * 100) / 100;
  const [first] = segments;
  const parts = [`M${round(first[0].x)} ${round(first[0].y)}`];
  for (const [, control1, control2, end] of segments) {
    parts.push(`C${round(control1.x)} ${round(control1.y)} ${round(control2.x)} ${round(control2.y)} ${round(end.x)} ${round(end.y)}`);
  }
  return `${parts.join("")}Z`;
}

/** Estado de uma peça: centro (em unidades da mesa), giro em quartos de volta, grupo e se já está fixa. */
export type PuzzlePieceState = { x: number; y: number; rot: number; group: number; fixed: boolean };

export type PuzzleProgress = {
  v: 1;
  seed: number;
  cols: number;
  rows: number;
  /** Largura e altura da célula em unidades da mesa (a largura é sempre 1). */
  cellHeight: number;
  pieces: PuzzlePieceState[];
  elapsedMs: number;
};

const roundTo = (value: number) => Math.round(value * 1000) / 1000;

/** Formato compacto para gravar: [x, y, giro, grupo, fixa]. */
export function encodePuzzleProgress(progress: PuzzleProgress): string {
  return JSON.stringify({
    ...progress,
    pieces: progress.pieces.map((piece) => [roundTo(piece.x), roundTo(piece.y), piece.rot, piece.group, piece.fixed ? 1 : 0]),
  });
}

export function decodePuzzleProgress(raw: unknown): PuzzleProgress | null {
  try {
    const parsed = (typeof raw === "string" ? JSON.parse(raw) : raw) as Record<string, unknown> | null;
    if (!parsed || parsed.v !== 1 || !Array.isArray(parsed.pieces)) return null;
    const cols = Number(parsed.cols);
    const rows = Number(parsed.rows);
    if (!Number.isInteger(cols) || !Number.isInteger(rows) || cols < 2 || rows < 2 || cols * rows !== parsed.pieces.length) return null;
    const pieces = (parsed.pieces as unknown[]).map((entry) => {
      const [x, y, rot, group, fixed] = entry as number[];
      return { x: Number(x), y: Number(y), rot: ((Number(rot) % 4) + 4) % 4, group: Number(group), fixed: fixed === 1 };
    });
    if (pieces.some((piece) => !Number.isFinite(piece.x) || !Number.isFinite(piece.y))) return null;
    return { v: 1, seed: Number(parsed.seed) >>> 0, cols, rows, cellHeight: Number(parsed.cellHeight) || 1, pieces, elapsedMs: Number(parsed.elapsedMs) || 0 };
  } catch {
    return null;
  }
}

/** Tempo mínimo possível para montar: impede pular direto para o prêmio (spec 0209, seção 5). */
export function puzzleMinimumMs(pieceCount: number): number {
  return Math.max(3000, pieceCount * 250);
}
