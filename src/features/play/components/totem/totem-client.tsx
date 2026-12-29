"use client";

import dynamic from "next/dynamic";
import { FullscreenCorner } from "./fullscreen-corner";

// O totem lê o token guardado no aparelho: carrega só no navegador.
const TotemApp = dynamic(() => import("./totem-app").then((module) => module.TotemApp), { ssr: false });

export function TotemClient({ gameId }: { gameId: string }) {
  return (
    <>
      <TotemApp gameId={gameId} />
      <FullscreenCorner />
    </>
  );
}
