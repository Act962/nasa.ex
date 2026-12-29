import type { Metadata } from "next";
import { Suspense } from "react";
import { QuizRankingClient } from "@/features/play/components/totem/quiz-ranking-client";

// Telão do Quiz (fase 3 do Órbita Play): ranking ao vivo, aberto com o link de um aparelho vinculado.

export const metadata: Metadata = { title: "Ranking · Órbita Play", robots: { index: false, follow: false } };

export default async function Page({ params }: { params: Promise<{ gameId: string }> }) {
  const { gameId } = await params;
  return (
    <Suspense>
      <QuizRankingClient gameId={gameId} />
    </Suspense>
  );
}
