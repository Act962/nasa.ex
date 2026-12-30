"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { EyeIcon, EyeOffIcon, Maximize2Icon, RotateCcwIcon, RotateCwIcon } from "lucide-react";
import { mediaUrl } from "../../lib/media-url";
import { firePlayConfetti } from "../../lib/play-confetti";
import { puzzlePieceCount } from "../../lib/play-settings";
import { createOrderedSaver } from "../../lib/ordered-saver";
import type { GameRendererProps } from "../../lib/play-types";
import {
  decodePuzzleProgress,
  encodePuzzleProgress,
  puzzleEdgesFor,
  puzzleGridFor,
  puzzlePieceSegments,
  segmentsToPath,
  type PuzzlePieceState,
} from "../../lib/puzzle-cut";
import { fixedCount, rotateGroup, snapGroups, type PuzzleBoard } from "../../lib/puzzle-engine";
import { DrawRetry } from "./draw-retry";
import { usePrizeDraw } from "./use-prize-draw";
import { usePuzzleTable } from "./use-puzzle-table";

// Quebra-cabeça de verdade (spec 0209): a foto vira peças com encaixe numa mesa livre.
// Montar rápido não muda a chance: terminar só libera o sorteio, conferido no servidor.

const MAX_SOURCE_SIDE = 4096;
const SAVE_DELAY_MS = 3000;

type LoadedImage = { source: HTMLCanvasElement | HTMLImageElement; width: number; height: number };

function useLoadedImage(url: string | null, maxSide: number): LoadedImage | null | "error" {
  const [state, setState] = useState<{ url: string | null; loaded: LoadedImage | null | "error" }>({ url: null, loaded: null });
  useEffect(() => {
    if (!url) return;
    const setLoaded = (loaded: LoadedImage | "error") => setState({ url, loaded });
    let isCancelled = false;
    const image = new Image();
    image.crossOrigin = "anonymous";
    image.onload = () => {
      if (isCancelled) return;
      const ratio = Math.min(1, maxSide / Math.max(image.naturalWidth, image.naturalHeight));
      if (ratio >= 1) return setLoaded({ source: image, width: image.naturalWidth, height: image.naturalHeight });
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(image.naturalWidth * ratio);
      canvas.height = Math.round(image.naturalHeight * ratio);
      canvas.getContext("2d")?.drawImage(image, 0, 0, canvas.width, canvas.height);
      setLoaded({ source: canvas, width: canvas.width, height: canvas.height });
    };
    image.onerror = () => {
      if (!isCancelled) setLoaded("error");
    };
    image.src = url;
    return () => {
      isCancelled = true;
    };
  }, [url, maxSide]);
  if (!url) return "error";
  // Enquanto a foto nova carrega, não devolve a antiga: a mesa só nasce com a foto certa.
  return state.url === url ? state.loaded : null;
}

export function PuzzleGame(props: GameRendererProps) {
  const { settings } = props;
  const imageUrl = mediaUrl(settings.puzzleImageUrl ?? settings.startImageUrl ?? settings.logoUrl);
  const maxPieces = props.maxPuzzlePieces ?? Number.POSITIVE_INFINITY;
  const pieceCount = Math.min(puzzlePieceCount(settings), maxPieces);
  const image = useLoadedImage(imageUrl, maxPieces <= 250 ? 2048 : MAX_SOURCE_SIDE);

  if (image === "error" || !image) {
    return (
      <p className="text-center text-xl font-semibold" style={{ color: settings.colors.text }}>
        {image === "error" ? "Escolha a imagem do quebra-cabeça no painel." : "Preparando as peças…"}
      </p>
    );
  }
  // Trocar a foto ou a quantidade de peças monta uma mesa nova do zero.
  return <PuzzleTable key={`${imageUrl}:${pieceCount}`} {...props} image={image} pieceCount={pieceCount} />;
}

type PuzzleTableProps = GameRendererProps & { image: LoadedImage; pieceCount: number };

function PuzzleTable({ settings, onPlay, onFinished, isDisabled, savedProgress, onSaveProgress, onExit, image, pieceCount }: PuzzleTableProps) {
  const [freshSeed] = useState(() => Math.floor(Math.random() * 2 ** 31));
  const initial = useMemo(() => {
    const grid = puzzleGridFor(pieceCount, image.width / image.height);
    const cellHeight = image.height / grid.rows / (image.width / grid.cols);
    const board: PuzzleBoard = { ...grid, cellHeight };
    const saved = decodePuzzleProgress(savedProgress);
    if (saved && saved.cols === grid.cols && saved.rows === grid.rows) {
      return { board, seed: saved.seed, pieces: saved.pieces, elapsedMs: saved.elapsedMs, isResumed: true };
    }
    return { board, seed: freshSeed, pieces: null, elapsedMs: 0, isResumed: false };
  }, [image, pieceCount, savedProgress, freshSeed]);

  const { board, seed } = initial;
  const total = board.cols * board.rows;
  const paths = useMemo(() => {
    const edges = puzzleEdgesFor(seed, board);
    return Array.from({ length: total }, (_, index) => new Path2D(segmentsToPath(puzzlePieceSegments(index % board.cols, Math.floor(index / board.cols), board, edges, 1, board.cellHeight))));
  }, [board, seed, total]);

  const [isRevealed, setIsRevealed] = useState(false);
  const [hint, setHint] = useState<string | null>(null);
  const hintTimerRef = useRef<number | null>(null);
  const showHint = useCallback((kind: "fixed_tapped" | "placed") => {
    setHint(kind === "placed" ? "Encaixou! Peça no lugar certo." : "Essa peça já está no lugar certo e fica presa.");
    if (hintTimerRef.current) window.clearTimeout(hintTimerRef.current);
    hintTimerRef.current = window.setTimeout(() => setHint(null), 2200);
  }, []);
  const [placed, setPlaced] = useState(() => (initial.pieces ? fixedCount(initial.pieces) : 0));
  const hasExitedRef = useRef(false);
  const elapsedRef = useRef(initial.elapsedMs);
  const saveTimerRef = useRef<number | null>(null);
  const isDirtyRef = useRef(false);
  const [saver] = useState(createOrderedSaver);
  const piecesForSaveRef = useRef<PuzzlePieceState[]>([]);

  // Quem usa o jogo recria estas funções a cada render: a referência evita desmontar e salvar em laço.
  const callbacksRef = useRef({ onSaveProgress, onExit });
  useEffect(() => {
    callbacksRef.current = { onSaveProgress, onExit };
  });

  const flushSave = useCallback(async () => {
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    saveTimerRef.current = null;
    const savePuzzle = callbacksRef.current.onSaveProgress;
    if (!isDirtyRef.current || !savePuzzle || piecesForSaveRef.current.length === 0) return;
    isDirtyRef.current = false;
    const encoded = encodePuzzleProgress({ v: 1, seed, cols: board.cols, rows: board.rows, cellHeight: board.cellHeight, pieces: piecesForSaveRef.current, elapsedMs: Math.round(elapsedRef.current) });
    saver.setLatest(encoded);
    if (!(await saver.flush(savePuzzle))) isDirtyRef.current = true;
  }, [board, saver, seed]);

  // Terminou: grava o estado final (o servidor confere) e só então pede o sorteio.
  const { isDrawing, hasFailed, drawPrize } = usePrizeDraw({
    requestPrize: async () => {
      isDirtyRef.current = true;
      await flushSave();
      return onPlay();
    },
    onFinished,
    revealDelayMs: 1500,
  });

  const handleChange = (pieces: PuzzlePieceState[]) => {
    piecesForSaveRef.current = pieces;
    isDirtyRef.current = true;
    const fixedPieces = fixedCount(pieces);
    setPlaced(fixedPieces);
    if (fixedPieces === pieces.length) {
      firePlayConfetti();
      drawPrize();
      return;
    }
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    saveTimerRef.current = window.setTimeout(() => void flushSave(), SAVE_DELAY_MS);
  };

  const table = usePuzzleTable({
    board,
    seed,
    initialPieces: initial.pieces,
    allowRotation: settings.puzzleRotation,
    scene: { board, source: image.source, sourceWidth: image.width, sourceHeight: image.height, paths, highlightColor: settings.colors.button },
    isRevealed,
    isLocked: Boolean(isDisabled) || isDrawing || placed >= total,
    onRelease: (pieces, movedGroups) => snapGroups(pieces, movedGroups, board).pieces,
    onRotate: rotateGroup,
    onChange: handleChange,
    onHint: showHint,
  });

  const { containerRef, canvasRef } = table;

  // Tempo de jogo: só conta com a tela visível. Ao sair da tela ou fechar, salva na hora.
  useEffect(() => {
    piecesForSaveRef.current = table.piecesRef.current;
    let last = performance.now();
    const tick = window.setInterval(() => {
      const now = performance.now();
      if (document.visibilityState === "visible") elapsedRef.current += now - last;
      last = now;
      const limitMinutes = settings.puzzleTimeLimitMinutes;
      const exitGame = callbacksRef.current.onExit;
      const isComplete = piecesForSaveRef.current.length > 0 && fixedCount(piecesForSaveRef.current) === piecesForSaveRef.current.length;
      if (limitMinutes && exitGame && elapsedRef.current > limitMinutes * 60_000 && !hasExitedRef.current && !isComplete) {
        hasExitedRef.current = true;
        isDirtyRef.current = true;
        void flushSave().then(exitGame);
      }
    }, 1000);
    const handleHide = () => {
      if (document.visibilityState === "hidden") void flushSave();
    };
    document.addEventListener("visibilitychange", handleHide);
    window.addEventListener("pagehide", handleHide);
    return () => {
      window.clearInterval(tick);
      document.removeEventListener("visibilitychange", handleHide);
      window.removeEventListener("pagehide", handleHide);
      void flushSave();
    };
  }, [flushSave, settings.puzzleTimeLimitMinutes, table.piecesRef]);

  // Montagem salva já completa (fechou antes do sorteio): pede o prêmio ao abrir.
  useEffect(() => {
    if (!initial.pieces || fixedCount(initial.pieces) !== initial.pieces.length) return;
    const timer = window.setTimeout(drawPrize, 0);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- só ao abrir a mesa
  }, []);

  const toolbarButton = "flex items-center gap-2 rounded-full bg-black/40 px-4 py-2 text-base font-semibold text-white backdrop-blur disabled:opacity-40";

  return (
    <div className="flex h-[calc(100cqh-170px)] w-[96cqw] flex-col items-center gap-3">
      <div className="flex w-full flex-wrap items-center justify-center gap-2" style={{ color: settings.colors.text }}>
        <span className="rounded-full bg-black/30 px-4 py-2 text-base font-bold">
          {placed}/{total} peças
        </span>
        {settings.puzzleRotation ? (
          <button type="button" className={toolbarButton} disabled={table.selectionSize === 0} onClick={table.rotateSelection}>
            <RotateCwIcon className="size-4" /> Girar
          </button>
        ) : null}
        {settings.puzzleReveal ? (
          <button type="button" className={toolbarButton} onClick={() => setIsRevealed((value) => !value)}>
            {isRevealed ? <EyeOffIcon className="size-4" /> : <EyeIcon className="size-4" />} {isRevealed ? "Esconder" : "Revelar"}
          </button>
        ) : null}
        <button type="button" className={toolbarButton} onClick={table.resetView}>
          <Maximize2Icon className="size-4" /> Ver tudo
        </button>
      </div>
      <div ref={containerRef} className="relative min-h-0 w-full flex-1 touch-none select-none">
        <canvas ref={canvasRef} className="absolute inset-0 size-full" />
        {table.rotateHandles ? (
          <>
            {(["left", "right"] as const).map((direction) => {
              const handles = table.rotateHandles as NonNullable<typeof table.rotateHandles>;
              const offset = handles.halfSize + 28;
              return (
                <button
                  key={direction}
                  type="button"
                  aria-label={direction === "left" ? "Girar para a esquerda" : "Girar para a direita"}
                  className="absolute flex size-11 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-red-600 text-white shadow-lg ring-2 ring-white/80 active:scale-95"
                  style={{ left: handles.x + (direction === "left" ? -offset : offset), top: handles.y }}
                  onPointerDown={(event) => event.stopPropagation()}
                  onClick={() => table.rotateHeldPiece(direction)}
                >
                  {direction === "left" ? <RotateCcwIcon className="size-5" /> : <RotateCwIcon className="size-5" />}
                </button>
              );
            })}
          </>
        ) : null}
        {hint ? (
          <span className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full bg-emerald-600/90 px-4 py-2 text-sm font-semibold text-white shadow-lg">{hint}</span>
        ) : null}
        {initial.isResumed && placed < total ? (
          <span className="pointer-events-none absolute left-1/2 top-2 -translate-x-1/2 rounded-full bg-black/50 px-4 py-1 text-sm font-semibold text-white">Continuando de onde você parou</span>
        ) : null}
      </div>
      <p className="text-lg font-semibold" style={{ color: settings.colors.text }}>
        {isDrawing ? "Sorteando seu prêmio…" : placed >= total ? "Muito bem!" : settings.puzzleRotation ? "Arraste as peças até a área de montagem · segure uma peça para girar" : "Arraste as peças até a área de montagem"}
      </p>
      {hasFailed ? <DrawRetry settings={settings} onRetry={drawPrize} /> : null}
    </div>
  );
}
