"use client";

import dynamic from "next/dynamic";

// O celular guarda a entrada na sala no navegador: carrega só no cliente.
const LivePlayerApp = dynamic(() => import("./live-player-app").then((module) => module.LivePlayerApp), { ssr: false });

export function LivePlayerClient({ code }: { code: string }) {
  return <LivePlayerApp initialCode={code} />;
}
