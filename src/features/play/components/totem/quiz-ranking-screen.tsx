"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { CrownIcon, TrophyIcon } from "lucide-react";
import { useTotemGame, useTotemQuizRanking } from "../../hooks/use-play-totem";
import { mediaUrl } from "../../lib/media-url";
import { PLAY_DEVICE_TOKEN_PARAM } from "../../lib/play-constants";
import { rememberDeviceToken } from "../../lib/offline-queue";
import { isAccessRevoked } from "../../lib/play-request-error";
import { GameStage } from "../game-stage";

// Ranking ao vivo do Quiz para o telão: os 10 primeiros, atualizando a cada 5 s.

const PODIUM_COLORS = ["#facc15", "#cbd5e1", "#f59e0b"];

export function QuizRankingScreen({ gameId }: { gameId: string }) {
  const searchParams = useSearchParams();
  const [deviceToken] = useState(() => rememberDeviceToken(gameId, searchParams.get(PLAY_DEVICE_TOKEN_PARAM)));
  const { data: gameData } = useTotemGame(gameId, deviceToken);
  const { data: ranking, error } = useTotemQuizRanking(gameId, deviceToken);

  if (!deviceToken || (error && (!ranking || isAccessRevoked(error)))) {
    return <div className="flex h-dvh items-center justify-center bg-slate-950 p-8 text-center text-3xl font-bold text-white">Abra o telão com o link de um aparelho vinculado ao jogo.</div>;
  }
  if (!gameData || !ranking) return <div className="flex h-dvh items-center justify-center bg-slate-950 text-2xl text-white">Carregando…</div>;

  const settings = gameData.game.settings;
  const logo = mediaUrl(settings.logoUrl);
  return (
    <GameStage settings={settings} className="h-dvh w-full">
      <div className="flex h-full w-full flex-col items-center gap-6 px-10 py-8" style={{ color: settings.colors.text }}>
        <div className="flex items-center gap-4">
          {logo ? <img src={logo} alt="" className="h-16 object-contain" /> : <TrophyIcon className="size-14" />}
          <h1 className="text-5xl font-extrabold md:text-7xl">{ranking.title}</h1>
        </div>
        {ranking.entries.length === 0 ? (
          <p className="mt-20 text-4xl font-semibold opacity-80">Seja o primeiro a jogar!</p>
        ) : (
          <ol className="flex w-full max-w-5xl flex-1 flex-col gap-3">
            {ranking.entries.map((entry) => {
              const podiumColor = PODIUM_COLORS[entry.position - 1];
              return (
                <li
                  key={entry.id}
                  className="flex items-center gap-6 rounded-3xl px-8 py-4 shadow-xl transition-all duration-500"
                  style={{ backgroundColor: podiumColor ? `${podiumColor}33` : "rgba(255,255,255,0.1)", outline: entry.position === 1 ? `3px solid ${podiumColor}` : undefined }}
                >
                  <span className="flex size-16 shrink-0 items-center justify-center rounded-full text-3xl font-black" style={{ backgroundColor: podiumColor ?? "rgba(255,255,255,0.2)", color: podiumColor ? "#0f172a" : undefined }}>
                    {entry.position === 1 ? <CrownIcon className="size-8" /> : entry.position}
                  </span>
                  <span className="flex-1 truncate text-4xl font-bold">{entry.name}</span>
                  <span className="text-2xl opacity-80">
                    {entry.correct}/{ranking.total} · {entry.seconds}s
                  </span>
                  <span className="w-40 text-right text-4xl font-black tabular-nums">{entry.score.toLocaleString("pt-BR")}</span>
                </li>
              );
            })}
          </ol>
        )}
      </div>
    </GameStage>
  );
}
