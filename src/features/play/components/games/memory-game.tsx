"use client";

import { useEffect, useState } from "react";
import { decodeMemoryProgress } from "../../lib/game-progress";
import { Gem, Gift, Heart, Rocket, Star, Trophy, type LucideIcon } from "lucide-react";
import { mediaUrl } from "../../lib/media-url";
import type { GameRendererProps } from "../../lib/play-types";
import { DrawRetry } from "./draw-retry";
import { usePrizeDraw } from "./use-prize-draw";
import { useProgressAutosave } from "./use-progress-autosave";

// Jogo da memória (spec 0204). A pessoa acha os 6 pares; ao terminar, o servidor sorteia o prêmio (RF-9).
// A habilidade não muda a chance: achar os pares é o que libera o sorteio.

const CARD_SYMBOLS: { icon: LucideIcon; color: string }[] = [
  { icon: Star, color: "#f59e0b" },
  { icon: Gift, color: "#ef4444" },
  { icon: Heart, color: "#ec4899" },
  { icon: Trophy, color: "#eab308" },
  { icon: Gem, color: "#0ea5e9" },
  { icon: Rocket, color: "#8b5cf6" },
];
const MISMATCH_FLIP_BACK_MS = 850;

type Card = { id: number; symbolIndex: number };

function shuffledDeck(): Card[] {
  const deck = CARD_SYMBOLS.flatMap((_, symbolIndex) => [symbolIndex, symbolIndex]).map((symbolIndex, id) => ({ id, symbolIndex }));
  for (let index = deck.length - 1; index > 0; index -= 1) {
    const swapWith = Math.floor(Math.random() * (index + 1));
    [deck[index], deck[swapWith]] = [deck[swapWith], deck[index]];
  }
  return deck;
}

const MEMORY_STYLES = `
.play-memory-card { perspective: 900px; }
.play-memory-inner { transition: transform 450ms ease; transform-style: preserve-3d; }
.play-memory-flipped .play-memory-inner { transform: rotateY(180deg); }
.play-memory-face { backface-visibility: hidden; -webkit-backface-visibility: hidden; }
.play-memory-front { transform: rotateY(180deg); }
@keyframes play-memory-match { 0%, 100% { transform: scale(1); } 50% { transform: scale(1.08); } }
`;

export function MemoryGame({ settings, onPlay, onFinished, isDisabled, savedProgress, onSaveProgress }: GameRendererProps) {
  // Voltou depois de sair (spec 0210): mesmas cartas no mesmo lugar e pares já achados.
  const [resumed] = useState(() => {
    const saved = decodeMemoryProgress(savedProgress);
    return saved && saved.deck.length === CARD_SYMBOLS.length * 2 && saved.deck.every((symbol) => symbol < CARD_SYMBOLS.length) ? saved : null;
  });
  const [deck] = useState<Card[]>(() => (resumed ? resumed.deck.map((symbolIndex, id) => ({ id, symbolIndex })) : shuffledDeck()));
  const [flippedIds, setFlippedIds] = useState<number[]>([]);
  const [matchedSymbols, setMatchedSymbols] = useState<number[]>(() => resumed?.matched ?? []);
  const [moves, setMoves] = useState(() => resumed?.moves ?? 0);
  const { isDrawing, hasFailed, drawPrize } = usePrizeDraw({ requestPrize: onPlay, onFinished, revealDelayMs: 900 });
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [elapsedSeconds, setElapsedSeconds] = useState(() => resumed?.elapsedSeconds ?? 0);
  const { schedule } = useProgressAutosave(onSaveProgress);
  const logo = mediaUrl(settings.logoUrl);
  const isComplete = matchedSymbols.length === CARD_SYMBOLS.length;

  useEffect(() => {
    if (!startedAt || isComplete) return;
    const resumedSeconds = resumed?.elapsedSeconds ?? 0;
    const timer = window.setInterval(() => setElapsedSeconds(resumedSeconds + Math.floor((performance.now() - startedAt) / 1000)), 500);
    return () => window.clearInterval(timer);
  }, [startedAt, isComplete, resumed]);

  // Pares todos achados antes de fechar: pede o prêmio ao abrir.
  useEffect(() => {
    if (!resumed || resumed.matched.length !== CARD_SYMBOLS.length) return;
    const timer = window.setTimeout(drawPrize, 0);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- só ao abrir
  }, []);

  // `timeStamp` do toque usa o mesmo relógio do performance.now() do cronômetro.
  const handleFlip = (card: Card, timeStamp: number) => {
    if (isDisabled || isComplete || flippedIds.length === 2 || flippedIds.includes(card.id) || matchedSymbols.includes(card.symbolIndex)) return;
    if (!startedAt) setStartedAt(timeStamp);
    const nextFlipped = [...flippedIds, card.id];
    setFlippedIds(nextFlipped);
    if (nextFlipped.length < 2) return;
    const nextMoves = moves + 1;
    setMoves(nextMoves);
    const [first, second] = nextFlipped.map((id) => deck.find((candidate) => candidate.id === id)!);
    const nextMatched = first.symbolIndex === second.symbolIndex ? [...matchedSymbols, first.symbolIndex] : matchedSymbols;
    schedule({ v: 1, kind: "MEMORY", deck: deck.map((item) => item.symbolIndex), matched: nextMatched, moves: nextMoves, elapsedSeconds });
    if (first.symbolIndex === second.symbolIndex) {
      setMatchedSymbols(nextMatched);
      setFlippedIds([]);
      if (matchedSymbols.length + 1 === CARD_SYMBOLS.length) drawPrize();
    } else {
      window.setTimeout(() => setFlippedIds([]), MISMATCH_FLIP_BACK_MS);
    }
  };

  return (
    <div className="flex flex-col items-center gap-5">
      <style>{MEMORY_STYLES}</style>
      <div className="flex gap-6 text-xl font-semibold" style={{ color: settings.colors.text }}>
        <span>Jogadas: {moves}</span>
        <span>Tempo: {elapsedSeconds}s</span>
        <span>Pares: {matchedSymbols.length}/{CARD_SYMBOLS.length}</span>
      </div>
      <div className="grid w-[min(92cqw,calc((100cqh-230px)*0.92),640px)] grid-cols-4 gap-3 md:gap-4">
        {deck.map((card) => {
          const isMatched = matchedSymbols.includes(card.symbolIndex);
          const isFaceUp = isMatched || flippedIds.includes(card.id);
          const symbol = CARD_SYMBOLS[card.symbolIndex];
          const SymbolIcon = symbol.icon;
          return (
            <button
              key={card.id}
              type="button"
              onClick={(event) => handleFlip(card, event.timeStamp)}
              className={`play-memory-card aspect-[3/4] ${isFaceUp ? "play-memory-flipped" : ""}`}
              aria-label={isFaceUp ? "Carta virada" : "Carta escondida"}
            >
              <div className="play-memory-inner relative size-full" style={{ animation: isMatched ? "play-memory-match 500ms ease" : undefined }}>
                <div
                  className="play-memory-face absolute inset-0 flex items-center justify-center rounded-2xl border-4 border-white/70 shadow-xl"
                  style={{ background: `linear-gradient(135deg, ${settings.colors.primary}, ${settings.colors.surface})` }}
                >
                  {logo ? <img src={logo} alt="" className="max-h-[45%] max-w-[70%] object-contain opacity-90" /> : <span className="text-5xl font-black text-white/80">?</span>}
                </div>
                <div className="play-memory-face play-memory-front absolute inset-0 flex items-center justify-center rounded-2xl bg-white shadow-xl" style={{ outline: isMatched ? `4px solid ${symbol.color}` : undefined }}>
                  <SymbolIcon className="size-[45%]" style={{ color: symbol.color }} strokeWidth={2.2} />
                </div>
              </div>
            </button>
          );
        })}
      </div>
      <p className="text-xl font-semibold" style={{ color: settings.colors.text }}>
        {isDrawing ? "Sorteando seu prêmio…" : isComplete ? "Muito bem!" : "Ache os pares"}
      </p>
      {hasFailed ? <DrawRetry settings={settings} onRetry={drawPrize} /> : null}
    </div>
  );
}
