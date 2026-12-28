"use client";

import dynamic from "next/dynamic";

// O telão lê o token guardado no aparelho: carrega só no navegador.
const QuizRankingScreen = dynamic(() => import("./quiz-ranking-screen").then((module) => module.QuizRankingScreen), { ssr: false });

export function QuizRankingClient({ gameId }: { gameId: string }) {
  return <QuizRankingScreen gameId={gameId} />;
}
