import { seededRandom, type PuzzleGrid, type PuzzlePieceState } from "./puzzle-cut";

// Regras da mesa do quebra-cabeça (spec 0209): espalhar, girar, ímã entre vizinhas e no lugar certo.
// Unidades da mesa: a célula tem largura 1 e altura `cellHeight`; a área de montagem começa em (0, 0).

export type PuzzleBoard = PuzzleGrid & { cellHeight: number };

/** Limites da mesa: a área de montagem no meio e uma faixa em volta para as peças soltas. */
export function puzzleTableBounds(board: PuzzleBoard) {
  const boardWidth = board.cols;
  const boardHeight = board.rows * board.cellHeight;
  const margin = Math.max(boardWidth, boardHeight) * 0.3 + 0.8;
  return { minX: -margin, minY: -margin, maxX: boardWidth + margin, maxY: boardHeight + margin, boardWidth, boardHeight };
}

export function correctCenter(index: number, board: PuzzleBoard) {
  const col = index % board.cols;
  const row = Math.floor(index / board.cols);
  return { x: col + 0.5, y: (row + 0.5) * board.cellHeight };
}

/** Peças espalhadas em volta da área de montagem, sem cair em cima dela. */
export function scatterPieces(board: PuzzleBoard, seed: number, allowRotation: boolean): PuzzlePieceState[] {
  const random = seededRandom(seed ^ 0x9e3779b9);
  const bounds = puzzleTableBounds(board);
  const total = board.cols * board.rows;
  return Array.from({ length: total }, (_, index) => {
    let x = 0;
    let y = 0;
    for (let attempt = 0; attempt < 40; attempt += 1) {
      x = bounds.minX + 0.6 + random() * (bounds.maxX - bounds.minX - 1.2);
      y = bounds.minY + 0.6 + random() * (bounds.maxY - bounds.minY - 1.2);
      const insideBoard = x > -0.6 && x < bounds.boardWidth + 0.6 && y > -0.6 && y < bounds.boardHeight + 0.6;
      if (!insideBoard) break;
    }
    return { x, y, rot: allowRotation ? Math.floor(random() * 4) : 0, group: index, fixed: false };
  });
}

/** Gira um vetor em quartos de volta no sentido horário. */
export function rotateVector(x: number, y: number, rot: number) {
  switch (((rot % 4) + 4) % 4) {
    case 1:
      return { x: -y, y: x };
    case 2:
      return { x: -x, y: -y };
    case 3:
      return { x: y, y: -x };
    default:
      return { x, y };
  }
}

export function groupMembers(pieces: PuzzlePieceState[], group: number): number[] {
  const members: number[] = [];
  pieces.forEach((piece, index) => {
    if (piece.group === group) members.push(index);
  });
  return members;
}

/** Gira o grupo de 90° em volta do centro da peça tocada. */
export function rotateGroup(pieces: PuzzlePieceState[], pivotIndex: number): PuzzlePieceState[] {
  const pivot = pieces[pivotIndex];
  if (pivot.fixed) return pieces;
  return pieces.map((piece) => {
    if (piece.group !== pivot.group) return piece;
    const turned = rotateVector(piece.x - pivot.x, piece.y - pivot.y, 1);
    return { ...piece, x: pivot.x + turned.x, y: pivot.y + turned.y, rot: (piece.rot + 1) % 4 };
  });
}

const SNAP_DISTANCE = 0.28;

/**
 * Depois de soltar: gruda os grupos movidos nas vizinhas certas e prende no lugar certo da área de montagem.
 * Devolve as peças novas e se algo encaixou (para o som/efeito).
 */
export function snapGroups(pieces: PuzzlePieceState[], movedGroups: number[], board: PuzzleBoard): { pieces: PuzzlePieceState[]; didSnap: boolean } {
  let next = pieces.map((piece) => ({ ...piece }));
  let didSnap = false;
  const queue = [...new Set(movedGroups)];

  while (queue.length) {
    const group = queue.shift() as number;
    const members = groupMembers(next, group);
    if (members.length === 0 || next[members[0]].fixed) continue;

    // 1) Lugar certo na área de montagem (só sem giro): o grupo inteiro fica fixo.
    if (next[members[0]].rot === 0) {
      const sample = members.find((index) => {
        const target = correctCenter(index, board);
        return Math.hypot(next[index].x - target.x, next[index].y - target.y) < SNAP_DISTANCE;
      });
      if (sample !== undefined) {
        for (const index of members) {
          const target = correctCenter(index, board);
          next[index] = { ...next[index], x: target.x, y: target.y, fixed: true, group: -1 };
        }
        didSnap = true;
        continue;
      }
    }

    // 2) Vizinha certa fora do lugar: o grupo movido vai até ela e os dois viram um grupo.
    let merged = false;
    for (const index of members) {
      const col = index % board.cols;
      const row = Math.floor(index / board.cols);
      const neighbors: [number, number, number][] = [];
      if (col > 0) neighbors.push([index - 1, -1, 0]);
      if (col < board.cols - 1) neighbors.push([index + 1, 1, 0]);
      if (row > 0) neighbors.push([index - board.cols, 0, -board.cellHeight]);
      if (row < board.rows - 1) neighbors.push([index + board.cols, 0, board.cellHeight]);
      for (const [neighborIndex, offsetX, offsetY] of neighbors) {
        const neighbor = next[neighborIndex];
        if (neighbor.group === group || neighbor.rot !== next[index].rot) continue;
        if (neighbor.fixed && next[index].rot !== 0) continue;
        const offset = rotateVector(offsetX, offsetY, next[index].rot);
        const expectedX = next[index].x + offset.x;
        const expectedY = next[index].y + offset.y;
        if (Math.hypot(neighbor.x - expectedX, neighbor.y - expectedY) >= SNAP_DISTANCE) continue;
        const shiftX = neighbor.x - expectedX;
        const shiftY = neighbor.y - expectedY;
        const targetGroup = neighbor.fixed ? -1 : neighbor.group;
        next = next.map((piece, pieceIndex) =>
          piece.group === group && pieceIndex !== neighborIndex
            ? { ...piece, x: piece.x + shiftX, y: piece.y + shiftY, group: targetGroup, fixed: neighbor.fixed }
            : piece,
        );
        didSnap = true;
        merged = true;
        if (!neighbor.fixed) queue.push(targetGroup);
        break;
      }
      if (merged) break;
    }
  }
  return { pieces: next, didSnap };
}

export function fixedCount(pieces: PuzzlePieceState[]) {
  return pieces.reduce((total, piece) => total + (piece.fixed ? 1 : 0), 0);
}
