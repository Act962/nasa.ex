"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { PLAY_TOTEM_PATH } from "../../lib/play-constants";

// Primeira tela do APK: guarda o link do jogo e reabre sempre nele.

const LAST_GAME_KEY = "orbita-play:last-game-url";

export function TotemLauncher() {
  const router = useRouter();
  const [link, setLink] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isChecking, setIsChecking] = useState(true);

  useEffect(() => {
    if ("serviceWorker" in navigator) void navigator.serviceWorker.register("/play-sw.js", { scope: "/totem" }).catch(() => undefined);
    const saved = window.localStorage.getItem(LAST_GAME_KEY);
    if (saved) router.replace(saved);
    else setIsChecking(false);
  }, [router]);

  const handleOpen = () => {
    try {
      const url = new URL(link.trim());
      if (!url.pathname.startsWith(`${PLAY_TOTEM_PATH}/`)) throw new Error("path");
      const target = `${url.pathname}${url.search}`;
      window.localStorage.setItem(LAST_GAME_KEY, target);
      router.replace(target);
    } catch {
      setError("Cole o link do totem gerado no painel do Órbita Play (aba Totem).");
    }
  };

  if (isChecking) return <div className="h-dvh bg-slate-950" />;
  return (
    <div className="flex h-dvh flex-col items-center justify-center gap-4 bg-slate-950 p-8 text-white">
      <p className="text-3xl font-bold">Órbita Play</p>
      <p className="max-w-md text-center text-white/70">Cole o link do totem gerado no painel (Órbita Play → jogo → Totem → Vincular aparelho).</p>
      <input value={link} onChange={(event) => setLink(event.target.value)} placeholder="https://…/totem/…" className="w-full max-w-lg rounded-xl bg-white/10 px-4 py-3 text-white outline-none ring-1 ring-white/20" />
      {error ? <p className="text-sm text-red-300">{error}</p> : null}
      <button type="button" onClick={handleOpen} className="rounded-full bg-yellow-400 px-8 py-3 font-bold text-slate-900">
        Abrir jogo
      </button>
    </div>
  );
}
