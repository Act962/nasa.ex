"use client";

import { useEffect, useRef, useState } from "react";
import { useRealtimeChannel } from "@/lib/realtime/use-realtime-channel";
import { bingoLetterFor } from "../../lib/bingo-card";

// Peças comuns do telão e do celular da partida ao vivo (spec 0205).

/** Assina o canal da partida e chama `onChanged` a cada aviso. O estado vem sempre da rota, não do evento. */
export function useLiveChannel(sessionId: string | null | undefined, onChanged: () => void) {
  const onChangedRef = useRef(onChanged);
  useEffect(() => {
    onChangedRef.current = onChanged;
  }, [onChanged]);
  const [handlers] = useState(() => ({ changed: () => onChangedRef.current() }));
  useRealtimeChannel(sessionId ? `play-live-${sessionId}` : null, handlers, { enabled: Boolean(sessionId) });
}

/** Segundos que faltam para `endsAt`, corrigindo o relógio do aparelho pelo do servidor. */
export function useCountdown(endsAt: string | null, serverNow: string | null) {
  const [secondsLeft, setSecondsLeft] = useState(0);
  useEffect(() => {
    if (!endsAt) return;
    const offsetMs = serverNow ? new Date(serverNow).getTime() - Date.now() : 0;
    const tick = () => setSecondsLeft(Math.max(0, Math.ceil((new Date(endsAt).getTime() - (Date.now() + offsetMs)) / 1000)));
    const firstTick = window.setTimeout(tick, 0);
    const timer = window.setInterval(tick, 250);
    return () => {
      window.clearTimeout(firstTick);
      window.clearInterval(timer);
    };
  }, [endsAt, serverNow]);
  return endsAt ? secondsLeft : 0;
}

export function BingoBall({ number, size = "lg", color }: { number: number; size?: "sm" | "lg"; color: string }) {
  const isLarge = size === "lg";
  return (
    <div
      className={`flex shrink-0 flex-col items-center justify-center rounded-full border-4 border-white bg-white font-extrabold text-slate-900 shadow-2xl ${isLarge ? "size-[min(34cqmin,260px)]" : "size-12"}`}
      style={{ boxShadow: `0 0 0 ${isLarge ? 10 : 4}px ${color}` }}
    >
      <span className={isLarge ? "text-[min(7cqmin,48px)] leading-none" : "text-[10px] leading-none"}>{bingoLetterFor(number)}</span>
      <span className={isLarge ? "text-[min(16cqmin,120px)] leading-none" : "text-lg leading-none"}>{number}</span>
    </div>
  );
}

export function LiveRanking({ ranking, title }: { ranking: { position: number; name: string; score: number }[]; title: string }) {
  if (ranking.length === 0) return null;
  return (
    <div className="w-full max-w-md space-y-2 rounded-3xl bg-black/30 p-4 text-left backdrop-blur">
      <p className="text-center text-lg font-bold">{title}</p>
      {ranking.map((entry) => (
        <div key={`${entry.position}-${entry.name}`} className="flex items-center gap-3 rounded-2xl bg-white/10 px-4 py-2 text-lg">
          <span className="w-8 text-center font-extrabold">{entry.position}º</span>
          <span className="flex-1 truncate font-semibold">{entry.name}</span>
          <span className="font-extrabold tabular-nums">{entry.score} pts</span>
        </div>
      ))}
    </div>
  );
}
