import { PUZZLE_TAB_RATIO, type PuzzlePieceState } from "../../lib/puzzle-cut";
import { puzzleTableBounds, type PuzzleBoard } from "../../lib/puzzle-engine";

// Desenho da mesa do quebra-cabeça em canvas (spec 0209, seção 3.6). Cada peça é a foto recortada pelo contorno.

export type PuzzleCamera = { scale: number; offsetX: number; offsetY: number };

export type PuzzleScene = {
  board: PuzzleBoard;
  source: CanvasImageSource;
  sourceWidth: number;
  sourceHeight: number;
  paths: Path2D[];
  highlightColor: string;
};

export function worldToScreen(camera: PuzzleCamera, x: number, y: number) {
  return { x: x * camera.scale + camera.offsetX, y: y * camera.scale + camera.offsetY };
}

export function screenToWorld(camera: PuzzleCamera, x: number, y: number) {
  return { x: (x - camera.offsetX) / camera.scale, y: (y - camera.offsetY) / camera.scale };
}

/** Câmera que mostra a mesa inteira no canvas. */
export function fitCamera(board: PuzzleBoard, width: number, height: number): PuzzleCamera {
  const bounds = puzzleTableBounds(board);
  const tableWidth = bounds.maxX - bounds.minX;
  const tableHeight = bounds.maxY - bounds.minY;
  const scale = Math.min(width / tableWidth, height / tableHeight);
  return {
    scale,
    offsetX: (width - tableWidth * scale) / 2 - bounds.minX * scale,
    offsetY: (height - tableHeight * scale) / 2 - bounds.minY * scale,
  };
}

export function drawBoardArea(context: CanvasRenderingContext2D, scene: PuzzleScene, camera: PuzzleCamera, isRevealed: boolean) {
  const bounds = puzzleTableBounds(scene.board);
  const origin = worldToScreen(camera, 0, 0);
  const width = bounds.boardWidth * camera.scale;
  const height = bounds.boardHeight * camera.scale;
  context.save();
  context.fillStyle = "rgba(255,255,255,0.10)";
  context.strokeStyle = "rgba(255,255,255,0.45)";
  context.lineWidth = 2;
  context.fillRect(origin.x, origin.y, width, height);
  context.strokeRect(origin.x, origin.y, width, height);
  if (isRevealed) {
    context.globalAlpha = 0.3;
    context.drawImage(scene.source, origin.x, origin.y, width, height);
  }
  context.restore();
}

/** Desenha uma peça; `isSelected` contorna com a cor de destaque. */
export function drawPiece(context: CanvasRenderingContext2D, scene: PuzzleScene, camera: PuzzleCamera, index: number, piece: PuzzlePieceState, isSelected: boolean) {
  const { board } = scene;
  const col = index % board.cols;
  const row = Math.floor(index / board.cols);
  const tab = Math.min(1, board.cellHeight) * PUZZLE_TAB_RATIO;
  const pixelsPerUnitX = scene.sourceWidth / board.cols;
  const pixelsPerUnitY = scene.sourceHeight / (board.rows * board.cellHeight);
  const screen = worldToScreen(camera, piece.x, piece.y);

  context.save();
  context.setTransform(camera.scale, 0, 0, camera.scale, screen.x, screen.y);
  context.rotate((piece.rot * Math.PI) / 2);
  const path = scene.paths[index];
  if (!piece.fixed) {
    context.shadowColor = "rgba(0,0,0,0.45)";
    context.shadowBlur = 6;
    context.shadowOffsetY = 2;
    context.fillStyle = "rgba(0,0,0,0.2)";
    context.fill(path);
    context.shadowColor = "transparent";
  }
  context.save();
  context.clip(path);
  const localLeft = -0.5 - tab;
  const localTop = -board.cellHeight / 2 - tab;
  const localWidth = 1 + tab * 2;
  const localHeight = board.cellHeight + tab * 2;
  context.drawImage(
    scene.source,
    (col + localLeft + 0.5) * pixelsPerUnitX,
    (row * board.cellHeight + localTop + board.cellHeight / 2) * pixelsPerUnitY,
    localWidth * pixelsPerUnitX,
    localHeight * pixelsPerUnitY,
    localLeft,
    localTop,
    localWidth,
    localHeight,
  );
  context.restore();
  context.lineWidth = (isSelected ? 3 : piece.fixed ? 0.6 : 1) / camera.scale;
  context.strokeStyle = isSelected ? scene.highlightColor : piece.fixed ? "rgba(0,0,0,0.18)" : "rgba(255,255,255,0.55)";
  context.stroke(path);
  context.restore();
}

/** A peça está na tela? Evita desenhar o que está fora quando há zoom. */
export function isPieceVisible(camera: PuzzleCamera, piece: PuzzlePieceState, width: number, height: number) {
  const screen = worldToScreen(camera, piece.x, piece.y);
  const radius = camera.scale * 1.2;
  return screen.x > -radius && screen.y > -radius && screen.x < width + radius && screen.y < height + radius;
}
