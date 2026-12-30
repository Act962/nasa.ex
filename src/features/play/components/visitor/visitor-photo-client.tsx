"use client";

import dynamic from "next/dynamic";

// A câmera e a jogada vivem no navegador do celular: carrega só no cliente.
const VisitorPhotoApp = dynamic(() => import("./visitor-photo-app").then((module) => module.VisitorPhotoApp), { ssr: false });

export function VisitorPhotoClient({ gameId }: { gameId: string }) {
  return <VisitorPhotoApp gameId={gameId} />;
}
