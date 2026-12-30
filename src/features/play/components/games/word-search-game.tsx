"use client";

import { useEffect, useRef, useState } from "react";
import { CheckIcon, TimerIcon } from "lucide-react";
import type { GameRendererProps } from "../../lib/play-types";
import { decodeWordSearchProgress } from "../../lib/game-progress";
import { firePlayConfetti } from "../../lib/play-confetti";
import { buildWordSearchGrid, cellsBetween, matchWord, type GridCell } from "../../lib/word-search-grid";
import { DrawRetry } from "./draw-retry";
import { usePrizeDraw } from "./use-prize-draw";
import { useProgressAutosave } from "./use-progress-autosave";

// Caça-palavras (spec 0204). Arraste o dedo sobre a palavra (ou toque na primeira e na última letra).
// Achadas todas, o servidor sorteia o prêmio; achar rápido não muda a chance.

const FOUND_COLORS = ["#f59e0b", "#10b981", "#3b82f6", "#ec4899", "#8b5cf6", "#ef4444", "#14b8a6", "#eab308"];

function formatClock(totalSeconds: number): string {
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

function cellKey(cell: GridCell): string {
  return `${cell.row}-${cell.column}`;
}

export function WordSearchGame({ settings, onPlay, onFinished, isDisabled, savedProgress, onSaveProgress }: GameRendererProps) {
  // Voltou depois de sair (spec 0210): mesma grade e palavras já achadas.
  const [resumed] = useState(() => {
    const saved = decodeWordSearchProgress(savedProgress);
    // Grade guardada sem palavra nenhuma nunca terminaria: começa outra.
    return saved && saved.grid.words.length > 0 ? saved : null;
  });
  const [grid] = useState(() => resumed?.grid ?? buildWordSearchGrid(settings.wordSearchWords, settings.wordSearchLevel));
  const [foundWords, setFoundWords] = useState<string[]>(() => resumed?.found.filter((word) => resumed.grid.words.some((placed) => placed.word === word)) ?? []);
  const { schedule } = useProgressAutosave(onSaveProgress);
  const [dragStart, setDragStart] = useState<GridCell | null>(null);
  const [dragEnd, setDragEnd] = useState<GridCell | null>(null);
  const [tapStart, setTapStart] = useState<GridCell | null>(null);
  const { isDrawing, hasFailed, drawPrize } = usePrizeDraw({ requestPrize: onPlay, onFinished, revealDelayMs: 1200 });
  const isComplete = grid.words.length > 0 && foundWords.length === grid.words.length;
  // Cronômetro: conta só com a tela visível e para quando a última palavra é achada; volta de onde parou.
  const [elapsedSeconds, setElapsedSeconds] = useState(() => resumed?.elapsedSeconds ?? 0);
  const elapsedRef = useRef(elapsedSeconds);
  useEffect(() => {
    if (isComplete) return;
    const tick = window.setInterval(() => {
      if (document.visibilityState !== "visible") return;
      elapsedRef.current += 1;
      setElapsedSeconds(elapsedRef.current);
    }, 1000);
    return () => window.clearInterval(tick);
  }, [isComplete]);

  // Achou todas antes de fechar: pede o prêmio ao abrir.
  useEffect(() => {
    if (!resumed || !isComplete) return;
    const timer = window.setTimeout(drawPrize, 0);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- só ao abrir
  }, []);

  const foundColorByCell = new Map<string, string>();
  grid.words.forEach((placed) => {
    const index = foundWords.indexOf(placed.word);
    if (index >= 0) placed.cells.forEach((cell) => foundColorByCell.set(cellKey(cell), FOUND_COLORS[index % FOUND_COLORS.length]));
  });
  const selectionStart = dragStart ?? tapStart;
  const selectedKeys = new Set(selectionStart && dragEnd ? cellsBetween(selectionStart, dragEnd).map(cellKey) : selectionStart ? [cellKey(selectionStart)] : []);

  const trySelection = (start: GridCell, end: GridCell) => {
    const word = matchWord(grid, cellsBetween(start, end), foundWords);
    if (!word) return false;
    const next = [...foundWords, word];
    setFoundWords(next);
    schedule({ v: 1, kind: "WORD_SEARCH", grid, found: next, elapsedSeconds: elapsedRef.current });
    if (next.length === grid.words.length) {
      firePlayConfetti();
      drawPrize();
    }
    return true;
  };

  const cellFromPoint = (clientX: number, clientY: number): GridCell | null => {
    const element = document.elementFromPoint(clientX, clientY) as HTMLElement | null;
    const value = element?.closest<HTMLElement>("[data-cell]")?.dataset.cell;
    if (!value) return null;
    const [row, column] = value.split("-").map(Number);
    return { row, column };
  };

  const handlePointerDown = (event: React.PointerEvent) => {
    if (isDisabled || isComplete) return;
    const cell = cellFromPoint(event.clientX, event.clientY);
    if (!cell) return;
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    setDragStart(cell);
    setDragEnd(cell);
  };

  const handlePointerMove = (event: React.PointerEvent) => {
    if (!dragStart) return;
    const cell = cellFromPoint(event.clientX, event.clientY);
    if (cell && (cell.row !== dragEnd?.row || cell.column !== dragEnd?.column)) setDragEnd(cell);
  };

  const handlePointerUp = () => {
    if (!dragStart || !dragEnd) return;
    const isTap = dragStart.row === dragEnd.row && dragStart.column === dragEnd.column;
    if (!isTap) {
      trySelection(dragStart, dragEnd);
      setTapStart(null);
    } else if (tapStart && cellKey(tapStart) !== cellKey(dragStart)) {
      trySelection(tapStart, dragStart);
      setTapStart(null);
    } else {
      setTapStart(tapStart ? null : dragStart);
    }
    setDragStart(null);
    setDragEnd(null);
  };

  return (
    <div className="flex flex-col items-center gap-4 [@container_(orientation:landscape)]:flex-row [@container_(orientation:landscape)]:items-start [@container_(orientation:landscape)]:gap-8">
      <div
        className="grid aspect-square w-[min(90cqw,calc(100cqh-230px),600px)] touch-none select-none gap-1 rounded-2xl bg-white p-2 shadow-2xl"
        style={{ gridTemplateColumns: `repeat(${grid.size}, minmax(0, 1fr))` }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={() => {
          setDragStart(null);
          setDragEnd(null);
        }}
      >
        {grid.letters.flatMap((line, row) =>
          line.map((letter, column) => {
            const key = cellKey({ row, column });
            const foundColor = foundColorByCell.get(key);
            const isSelected = selectedKeys.has(key);
            return (
              <div
                key={key}
                data-cell={key}
                className="flex items-center justify-center rounded-md text-[clamp(11px,2.6cqmin,28px)] font-extrabold text-slate-800 transition-colors"
                style={{ backgroundColor: isSelected ? settings.colors.button : foundColor ? `${foundColor}80` : "#f1f5f9", color: isSelected ? settings.colors.buttonText : undefined }}
              >
                {letter}
              </div>
            );
          }),
        )}
      </div>
      <div className="flex flex-col items-center gap-3 [@container_(orientation:landscape)]:w-52 [@container_(orientation:landscape)]:items-start">
        <div className="flex items-center gap-3" style={{ color: settings.colors.text }}>
          <p className="text-lg font-semibold">
            Ache as palavras ({foundWords.length}/{grid.words.length})
          </p>
          <span className="flex items-center gap-1 rounded-full bg-black/30 px-3 py-1 text-base font-bold tabular-nums" aria-label="Tempo">
            <TimerIcon className="size-4" /> {formatClock(elapsedSeconds)}
          </span>
        </div>
        <ul className="flex max-w-[90cqw] flex-wrap justify-center gap-2 [@container_(orientation:landscape)]:flex-col [@container_(orientation:landscape)]:justify-start">
          {grid.words.map((placed) => {
            const index = foundWords.indexOf(placed.word);
            const isFound = index >= 0;
            return (
              <li
                key={placed.word}
                className="flex items-center gap-2 rounded-full px-4 py-1.5 text-lg font-bold"
                style={{ backgroundColor: isFound ? FOUND_COLORS[index % FOUND_COLORS.length] : "rgba(255,255,255,0.15)", color: isFound ? "#fff" : settings.colors.text }}
              >
                {isFound ? <CheckIcon className="size-4" /> : null}
                <span className={isFound ? "line-through" : undefined}>{placed.word}</span>
              </li>
            );
          })}
        </ul>
        <p className="text-lg font-semibold" style={{ color: settings.colors.text }}>
          {isDrawing ? "Sorteando seu prêmio…" : isComplete ? `Você achou todas em ${formatClock(elapsedSeconds)}!` : tapStart ? "Agora toque na última letra" : "Arraste o dedo sobre a palavra"}
        </p>
        {hasFailed ? <DrawRetry settings={settings} onRetry={drawPrize} /> : null}
      </div>
    </div>
  );
}
