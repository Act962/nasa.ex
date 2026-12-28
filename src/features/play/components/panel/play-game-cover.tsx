"use client";

import { useState } from "react";
import { PLAY_GAME_COVERS } from "../../lib/play-covers";
import type { PlayGameTypeValue } from "../../lib/play-settings";

// Capa do jogo. Enquanto a imagem não existir, fica um fundo escuro de espaço com o nome do jogo.
export function PlayGameCover({ type, label, className = "" }: { type: PlayGameTypeValue; label: string; className?: string }) {
  const [hasFailed, setHasFailed] = useState(false);
  return (
    <div className={`relative overflow-hidden bg-gradient-to-br from-slate-950 via-indigo-950 to-violet-900 ${className}`}>
      {hasFailed ? (
        <span className="absolute inset-0 flex items-center justify-center px-3 text-center text-xl font-extrabold text-white/90">{label}</span>
      ) : (
        // eslint-disable-next-line @next/next/no-img-element -- capa estática em public/, sem otimização
        <img src={PLAY_GAME_COVERS[type]} alt={label} onError={() => setHasFailed(true)} className="size-full object-cover transition duration-500 group-hover:scale-105" />
      )}
    </div>
  );
}
