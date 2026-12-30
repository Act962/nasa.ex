"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { PuzzlePieceState } from "../../lib/puzzle-cut";
import { groupMembers, puzzleTableBounds, rotateVector, scatterPieces, type PuzzleBoard } from "../../lib/puzzle-engine";
import { drawBoardArea, drawPiece, fitCamera, isPieceVisible, screenToWorld, worldToScreen, type PuzzleCamera, type PuzzleScene } from "./puzzle-canvas";

// Mesa do quebra-cabeça: desenho, zoom e gestos (spec 0209, seção 3.4).
// Regras que não podem falhar: peça fixa no lugar certo é intocável; dois dedos nunca movem peça.

const LONG_PRESS_MS = 600;
const DOUBLE_TAP_MS = 320;
const MOVE_THRESHOLD_PX = 8;
const MAX_ZOOM = 6;

type Mode =
  | { kind: "idle" }
  | { kind: "pending"; downX: number; downY: number }
  | { kind: "marquee"; downX: number; downY: number; currentX: number; currentY: number }
  | { kind: "drag"; downX: number; downY: number; start: Map<number, { x: number; y: number }>; hasMoved: boolean; tappedIndex: number }
  | { kind: "pinch"; startDistance: number; startMidX: number; startMidY: number; startCamera: PuzzleCamera }
  | { kind: "pan"; lastX: number; lastY: number }
  | { kind: "ending" };

export type RotateHandles = { x: number; y: number; halfSize: number };

type Options = {
  board: PuzzleBoard;
  seed: number;
  initialPieces: PuzzlePieceState[] | null;
  allowRotation: boolean;
  scene: PuzzleScene;
  isRevealed: boolean;
  isLocked: boolean;
  onRelease: (pieces: PuzzlePieceState[], movedGroups: number[]) => PuzzlePieceState[];
  onRotate: (pieces: PuzzlePieceState[], pivotIndex: number) => PuzzlePieceState[];
  onChange: (pieces: PuzzlePieceState[]) => void;
  /** Aviso curto para o jogador: tocou numa peça já presa, ou uma peça acabou de encaixar no lugar. */
  onHint?: (kind: "fixed_tapped" | "placed") => void;
};

export function usePuzzleTable(options: Options) {
  const { board, scene } = options;
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const staticLayerRef = useRef<HTMLCanvasElement | null>(null);
  const hitContextRef = useRef<CanvasRenderingContext2D | null>(null);
  const [startingPieces] = useState(() => options.initialPieces ?? scatterPieces(board, options.seed, options.allowRotation));
  const piecesRef = useRef<PuzzlePieceState[]>(startingPieces);
  const orderRef = useRef<number[]>(startingPieces.map((_, index) => index));
  const selectionRef = useRef<Set<number>>(new Set());
  const cameraRef = useRef<PuzzleCamera>({ scale: 1, offsetX: 0, offsetY: 0 });
  const fitScaleRef = useRef(1);
  const sizeRef = useRef({ width: 0, height: 0 });
  const pointersRef = useRef(new Map<number, { x: number; y: number }>());
  const modeRef = useRef<Mode>({ kind: "idle" });
  const longPressRef = useRef<number | null>(null);
  const lastTapRef = useRef<{ group: number; at: number } | null>(null);
  const frameRef = useRef<number | null>(null);
  const optionsRef = useRef(options);
  useEffect(() => {
    optionsRef.current = options;
  });
  const [selectionSize, setSelectionSize] = useState(0);
  /** Botões de girar que aparecem ao segurar uma peça; somem quando ela é arrastada. */
  const [rotateHandles, setRotateHandles] = useState<RotateHandles | null>(null);
  const rotateHandlesIndexRef = useRef<number | null>(null);

  const hideRotateHandles = useCallback(() => {
    if (rotateHandlesIndexRef.current === null) return;
    rotateHandlesIndexRef.current = null;
    setRotateHandles(null);
  }, []);

  const showRotateHandles = useCallback((index: number) => {
    const piece = piecesRef.current[index];
    if (!piece || piece.fixed) return hideRotateHandles();
    const camera = cameraRef.current;
    const center = worldToScreen(camera, piece.x, piece.y);
    // A mesa desenha em pixels do aparelho; os botões ficam em pixels da tela.
    const canvas = canvasRef.current;
    const pixelRatio = canvas && canvas.clientWidth ? canvas.width / canvas.clientWidth : 1;
    rotateHandlesIndexRef.current = index;
    setRotateHandles({ x: center.x / pixelRatio, y: center.y / pixelRatio, halfSize: (camera.scale * 0.5) / pixelRatio });
  }, [hideRotateHandles]);

  const setSelection = useCallback((indices: Iterable<number>) => {
    selectionRef.current = new Set(indices);
    setSelectionSize(selectionRef.current.size);
  }, []);

  const drawScene = useCallback((context: CanvasRenderingContext2D, skip?: Set<number>) => {
    const { width, height } = sizeRef.current;
    const camera = cameraRef.current;
    const { scene: currentScene, isRevealed } = optionsRef.current;
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.clearRect(0, 0, width, height);
    drawBoardArea(context, currentScene, camera, isRevealed);
    const pieces = piecesRef.current;
    for (const fixedFirst of [true, false]) {
      for (const index of orderRef.current) {
        const piece = pieces[index];
        if (piece.fixed !== fixedFirst || skip?.has(index) || !isPieceVisible(camera, piece, width, height)) continue;
        drawPiece(context, currentScene, camera, index, piece, selectionRef.current.has(index));
      }
    }
  }, []);

  const render = useCallback(() => {
    if (frameRef.current !== null) return;
    frameRef.current = window.requestAnimationFrame(() => {
      frameRef.current = null;
      const canvas = canvasRef.current;
      const context = canvas?.getContext("2d");
      if (!canvas || !context) return;
      const mode = modeRef.current;
      const staticLayer = staticLayerRef.current;
      if ((mode.kind === "drag" || mode.kind === "marquee") && staticLayer) {
        context.setTransform(1, 0, 0, 1, 0, 0);
        context.clearRect(0, 0, canvas.width, canvas.height);
        context.drawImage(staticLayer, 0, 0);
        if (mode.kind === "drag") {
          for (const index of orderRef.current) {
            if (mode.start.has(index)) drawPiece(context, optionsRef.current.scene, cameraRef.current, index, piecesRef.current[index], true);
          }
        } else {
          context.save();
          context.strokeStyle = optionsRef.current.scene.highlightColor;
          context.fillStyle = "rgba(255,255,255,0.12)";
          context.lineWidth = 2;
          context.setLineDash([8, 6]);
          const left = Math.min(mode.downX, mode.currentX);
          const top = Math.min(mode.downY, mode.currentY);
          context.fillRect(left, top, Math.abs(mode.currentX - mode.downX), Math.abs(mode.currentY - mode.downY));
          context.strokeRect(left, top, Math.abs(mode.currentX - mode.downX), Math.abs(mode.currentY - mode.downY));
          context.restore();
        }
        return;
      }
      drawScene(context);
    });
  }, [drawScene]);

  /** Desenha tudo menos `skip` numa camada parada: durante o arrasto só as peças em movimento são redesenhadas. */
  const buildStaticLayer = useCallback(
    (skip?: Set<number>) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      if (!staticLayerRef.current) staticLayerRef.current = document.createElement("canvas");
      const layer = staticLayerRef.current;
      if (layer.width !== canvas.width) layer.width = canvas.width;
      if (layer.height !== canvas.height) layer.height = canvas.height;
      const context = layer.getContext("2d");
      if (context) drawScene(context, skip);
    },
    [drawScene],
  );

  const resetView = useCallback(() => {
    const { width, height } = sizeRef.current;
    if (!width || !height) return;
    cameraRef.current = fitCamera(board, width, height);
    fitScaleRef.current = cameraRef.current.scale;
    hideRotateHandles();
    render();
  }, [board, hideRotateHandles, render]);

  // Tamanho do canvas acompanha o espaço disponível, em pixels reais da tela.
  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;
    const resize = () => {
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      const width = Math.max(1, Math.round(container.clientWidth * ratio));
      const height = Math.max(1, Math.round(container.clientHeight * ratio));
      if (width === sizeRef.current.width && height === sizeRef.current.height) return;
      canvas.width = width;
      canvas.height = height;
      sizeRef.current = { width, height };
      resetView();
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(container);
    return () => observer.disconnect();
  }, [resetView]);

  useEffect(() => {
    render();
  }, [render, options.isRevealed, scene]);

  const toCanvasPoint = useCallback((event: PointerEvent | WheelEvent) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return { x: ((event.clientX - rect.left) / rect.width) * canvas.width, y: ((event.clientY - rect.top) / rect.height) * canvas.height };
  }, []);

  /** Peça sob o dedo (de cima para baixo). Por padrão só peças soltas: a fixa nunca é devolvida para mexer. */
  const hitTest = useCallback((screenX: number, screenY: number, wantFixed = false): number | null => {
    if (!hitContextRef.current) hitContextRef.current = document.createElement("canvas").getContext("2d");
    const hitContext = hitContextRef.current;
    if (!hitContext) return null;
    const world = screenToWorld(cameraRef.current, screenX, screenY);
    const pieces = piecesRef.current;
    const order = orderRef.current;
    for (let position = order.length - 1; position >= 0; position -= 1) {
      const index = order[position];
      const piece = pieces[index];
      if (piece.fixed !== wantFixed || Math.abs(world.x - piece.x) > 1 || Math.abs(world.y - piece.y) > 1.2) continue;
      const local = rotateVector(world.x - piece.x, world.y - piece.y, 4 - piece.rot);
      if (hitContext.isPointInPath(optionsRef.current.scene.paths[index], local.x, local.y)) return index;
    }
    return null;
  }, []);

  const bringToTop = useCallback((indices: Set<number>) => {
    orderRef.current = [...orderRef.current.filter((index) => !indices.has(index)), ...orderRef.current.filter((index) => indices.has(index))];
  }, []);

  const withGroups = useCallback((indices: Iterable<number>) => {
    const pieces = piecesRef.current;
    const result = new Set<number>();
    for (const index of indices) {
      if (pieces[index].fixed) continue;
      for (const member of groupMembers(pieces, pieces[index].group)) result.add(member);
    }
    return result;
  }, []);

  const commit = useCallback(
    (pieces: PuzzlePieceState[]) => {
      const fixedBefore = piecesRef.current.filter((piece) => piece.fixed).length;
      piecesRef.current = pieces;
      if (pieces.filter((piece) => piece.fixed).length > fixedBefore) optionsRef.current.onHint?.("placed");
      const remaining = [...selectionRef.current].filter((index) => !pieces[index].fixed);
      setSelection(remaining);
      optionsRef.current.onChange(pieces);
      render();
    },
    [render, setSelection],
  );

  const rotateSelection = useCallback(() => {
    if (!optionsRef.current.allowRotation || optionsRef.current.isLocked) return;
    let pieces = piecesRef.current;
    const handledGroups = new Set<number>();
    const pivots: number[] = [];
    for (const index of selectionRef.current) {
      const group = pieces[index].group;
      if (handledGroups.has(group) || pieces[index].fixed) continue;
      handledGroups.add(group);
      pivots.push(index);
    }
    for (const pivot of pivots) pieces = optionsRef.current.onRotate(pieces, pivot);
    pieces = optionsRef.current.onRelease(pieces, [...handledGroups]);
    commit(pieces);
  }, [commit]);

  const rotateHeldPiece = useCallback(
    (direction: "left" | "right") => {
      const index = rotateHandlesIndexRef.current;
      if (index === null || !optionsRef.current.allowRotation || optionsRef.current.isLocked) return;
      const group = piecesRef.current[index].group;
      let pieces = piecesRef.current;
      for (let turn = 0; turn < (direction === "right" ? 1 : 3); turn += 1) pieces = optionsRef.current.onRotate(pieces, index);
      commit(optionsRef.current.onRelease(pieces, [group]));
      showRotateHandles(index);
    },
    [commit, showRotateHandles],
  );

  const clearLongPress = () => {
    if (longPressRef.current) window.clearTimeout(longPressRef.current);
    longPressRef.current = null;
  };

  /** Arrasto em andamento é desfeito: as peças voltam ao ponto de partida (CA-3). */
  const cancelDrag = useCallback(() => {
    const mode = modeRef.current;
    if (mode.kind !== "drag") return;
    piecesRef.current = piecesRef.current.map((piece, index) => {
      const start = mode.start.get(index);
      return start ? { ...piece, x: start.x, y: start.y } : piece;
    });
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const startPinch = () => {
      const [first, second] = [...pointersRef.current.values()];
      cancelDrag();
      clearLongPress();
      hideRotateHandles();
      modeRef.current = {
        kind: "pinch",
        startDistance: Math.max(1, Math.hypot(second.x - first.x, second.y - first.y)),
        startMidX: (first.x + second.x) / 2,
        startMidY: (first.y + second.y) / 2,
        startCamera: { ...cameraRef.current },
      };
      render();
    };

    const handleDown = (event: PointerEvent) => {
      event.preventDefault();
      canvas.setPointerCapture(event.pointerId);
      const point = toCanvasPoint(event);
      pointersRef.current.set(event.pointerId, point);
      hideRotateHandles();
      if (pointersRef.current.size === 2) return startPinch();
      if (pointersRef.current.size > 2) return;
      if (event.pointerType === "mouse" && event.button !== 0) {
        modeRef.current = { kind: "pan", lastX: point.x, lastY: point.y };
        return;
      }
      if (optionsRef.current.isLocked) return;

      const hit = hitTest(point.x, point.y);
      if (hit === null) {
        modeRef.current = { kind: "pending", downX: point.x, downY: point.y };
        clearLongPress();
        longPressRef.current = window.setTimeout(() => {
          if (modeRef.current.kind !== "pending") return;
          // Toque longo no vazio: todas as peças soltas da mesa.
          setSelection(piecesRef.current.flatMap((piece, index) => (piece.fixed ? [] : [index])));
          modeRef.current = { kind: "idle" };
          render();
        }, LONG_PRESS_MS);
        return;
      }

      const group = piecesRef.current[hit].group;
      const lastTap = lastTapRef.current;
      if (optionsRef.current.allowRotation && lastTap && lastTap.group === group && performance.now() - lastTap.at < DOUBLE_TAP_MS) {
        lastTapRef.current = null;
        let pieces = optionsRef.current.onRotate(piecesRef.current, hit);
        pieces = optionsRef.current.onRelease(pieces, [group]);
        modeRef.current = { kind: "idle" };
        return commit(pieces);
      }

      if (!selectionRef.current.has(hit)) setSelection(withGroups([hit]));
      const moving = new Set(selectionRef.current);
      bringToTop(moving);
      const start = new Map<number, { x: number; y: number }>();
      for (const index of moving) start.set(index, { x: piecesRef.current[index].x, y: piecesRef.current[index].y });
      modeRef.current = { kind: "drag", downX: point.x, downY: point.y, start, hasMoved: false, tappedIndex: hit };
      if (optionsRef.current.allowRotation) {
        clearLongPress();
        longPressRef.current = window.setTimeout(() => {
          const current = modeRef.current;
          // Segurou a peça sem arrastar: aparecem os botões de girar.
          if (current.kind === "drag" && !current.hasMoved) showRotateHandles(current.tappedIndex);
        }, LONG_PRESS_MS);
      }
      buildStaticLayer(moving);
      render();
    };

    const handleMove = (event: PointerEvent) => {
      if (!pointersRef.current.has(event.pointerId)) return;
      const point = toCanvasPoint(event);
      pointersRef.current.set(event.pointerId, point);
      const mode = modeRef.current;

      if (mode.kind === "pinch" && pointersRef.current.size >= 2) {
        const [first, second] = [...pointersRef.current.values()];
        const distance = Math.hypot(second.x - first.x, second.y - first.y);
        const midX = (first.x + second.x) / 2;
        const midY = (first.y + second.y) / 2;
        const scale = Math.min(Math.max(mode.startCamera.scale * (distance / mode.startDistance), fitScaleRef.current), fitScaleRef.current * MAX_ZOOM);
        const anchor = screenToWorld(mode.startCamera, mode.startMidX, mode.startMidY);
        cameraRef.current = { scale, offsetX: midX - anchor.x * scale, offsetY: midY - anchor.y * scale };
        return render();
      }
      if (mode.kind === "pan") {
        cameraRef.current = { ...cameraRef.current, offsetX: cameraRef.current.offsetX + point.x - mode.lastX, offsetY: cameraRef.current.offsetY + point.y - mode.lastY };
        modeRef.current = { ...mode, lastX: point.x, lastY: point.y };
        return render();
      }
      if (mode.kind === "pending") {
        if (Math.hypot(point.x - mode.downX, point.y - mode.downY) < MOVE_THRESHOLD_PX) return;
        clearLongPress();
        modeRef.current = { kind: "marquee", downX: mode.downX, downY: mode.downY, currentX: point.x, currentY: point.y };
        buildStaticLayer();
        return render();
      }
      if (mode.kind === "marquee") {
        modeRef.current = { ...mode, currentX: point.x, currentY: point.y };
        return render();
      }
      if (mode.kind === "drag") {
        const distance = Math.hypot(point.x - mode.downX, point.y - mode.downY);
        if (!mode.hasMoved && distance < MOVE_THRESHOLD_PX) return;
        if (!mode.hasMoved) {
          clearLongPress();
          hideRotateHandles();
        }
        mode.hasMoved = true;
        const camera = cameraRef.current;
        const bounds = puzzleTableBounds(optionsRef.current.board);
        let deltaX = (point.x - mode.downX) / camera.scale;
        let deltaY = (point.y - mode.downY) / camera.scale;
        // Nenhuma peça sai da mesa: o grupo inteiro para na borda.
        for (const start of mode.start.values()) {
          deltaX = Math.min(Math.max(deltaX, bounds.minX + 0.5 - start.x), bounds.maxX - 0.5 - start.x);
          deltaY = Math.min(Math.max(deltaY, bounds.minY + 0.5 - start.y), bounds.maxY - 0.5 - start.y);
        }
        const pieces = piecesRef.current.slice();
        for (const [index, start] of mode.start) pieces[index] = { ...pieces[index], x: start.x + deltaX, y: start.y + deltaY };
        piecesRef.current = pieces;
        render();
      }
    };

    const handleUp = (event: PointerEvent) => {
      if (!pointersRef.current.has(event.pointerId)) return;
      pointersRef.current.delete(event.pointerId);
      const mode = modeRef.current;
      clearLongPress();

      if (mode.kind === "pinch" || mode.kind === "ending") {
        // Depois da pinça, o dedo que sobra não arrasta nada até todos saírem da tela.
        modeRef.current = pointersRef.current.size > 0 ? { kind: "ending" } : { kind: "idle" };
        return render();
      }
      if (mode.kind === "pan") {
        modeRef.current = { kind: "idle" };
        return;
      }
      if (mode.kind === "pending") {
        modeRef.current = { kind: "idle" };
        setSelection([]);
        if (hitTest(mode.downX, mode.downY, true) !== null) optionsRef.current.onHint?.("fixed_tapped");
        return render();
      }
      if (mode.kind === "marquee") {
        const topLeft = screenToWorld(cameraRef.current, Math.min(mode.downX, mode.currentX), Math.min(mode.downY, mode.currentY));
        const bottomRight = screenToWorld(cameraRef.current, Math.max(mode.downX, mode.currentX), Math.max(mode.downY, mode.currentY));
        const inside = piecesRef.current.flatMap((piece, index) =>
          !piece.fixed && piece.x >= topLeft.x && piece.x <= bottomRight.x && piece.y >= topLeft.y && piece.y <= bottomRight.y ? [index] : [],
        );
        modeRef.current = { kind: "idle" };
        setSelection(withGroups(inside));
        return render();
      }
      if (mode.kind === "drag") {
        modeRef.current = { kind: "idle" };
        if (!mode.hasMoved) {
          lastTapRef.current = { group: piecesRef.current[mode.tappedIndex].group, at: performance.now() };
          return render();
        }
        lastTapRef.current = null;
        const movedGroups = [...new Set([...mode.start.keys()].map((index) => piecesRef.current[index].group))];
        commit(optionsRef.current.onRelease(piecesRef.current, movedGroups));
      }
    };

    const handleWheel = (event: WheelEvent) => {
      event.preventDefault();
      hideRotateHandles();
      const point = toCanvasPoint(event);
      const camera = cameraRef.current;
      const scale = Math.min(Math.max(camera.scale * Math.exp(-event.deltaY * 0.0015), fitScaleRef.current), fitScaleRef.current * MAX_ZOOM);
      const anchor = screenToWorld(camera, point.x, point.y);
      cameraRef.current = { scale, offsetX: point.x - anchor.x * scale, offsetY: point.y - anchor.y * scale };
      render();
    };

    const preventMenu = (event: Event) => event.preventDefault();
    canvas.addEventListener("pointerdown", handleDown);
    canvas.addEventListener("pointermove", handleMove);
    canvas.addEventListener("pointerup", handleUp);
    canvas.addEventListener("pointercancel", handleUp);
    canvas.addEventListener("wheel", handleWheel, { passive: false });
    canvas.addEventListener("contextmenu", preventMenu);
    return () => {
      canvas.removeEventListener("pointerdown", handleDown);
      canvas.removeEventListener("pointermove", handleMove);
      canvas.removeEventListener("pointerup", handleUp);
      canvas.removeEventListener("pointercancel", handleUp);
      canvas.removeEventListener("wheel", handleWheel);
      canvas.removeEventListener("contextmenu", preventMenu);
      clearLongPress();
    };
  }, [bringToTop, buildStaticLayer, cancelDrag, commit, hideRotateHandles, hitTest, render, setSelection, showRotateHandles, toCanvasPoint, withGroups]);

  return { containerRef, canvasRef, piecesRef, selectionSize, rotateSelection, resetView, rotateHandles, rotateHeldPiece, hideRotateHandles };
}
