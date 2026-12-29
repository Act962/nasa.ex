"use client";

import dynamic from "next/dynamic";

// O link aberto guarda a jogada em andamento no navegador: carrega só no cliente.
const OnlinePlayApp = dynamic(() => import("./online-play-app").then((module) => module.OnlinePlayApp), { ssr: false });

export function OnlinePlayClient({ gameId }: { gameId: string }) {
  return <OnlinePlayApp gameId={gameId} />;
}
