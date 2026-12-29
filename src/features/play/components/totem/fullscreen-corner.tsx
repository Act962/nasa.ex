"use client";

import { useEffect, useRef, useState } from "react";
import { MaximizeIcon, MinimizeIcon } from "lucide-react";

// Canto superior direito do totem: um toque mostra o botão de tela cheia, que some sozinho depois.

const VISIBLE_MS = 4000;

type FullscreenDocument = Document & { webkitFullscreenElement?: Element | null; webkitExitFullscreen?: () => Promise<void> };
type FullscreenElement = HTMLElement & { webkitRequestFullscreen?: () => Promise<void> };

function currentFullscreenElement() {
  const fullscreenDocument = document as FullscreenDocument;
  return document.fullscreenElement ?? fullscreenDocument.webkitFullscreenElement ?? null;
}

async function toggleFullscreen() {
  const fullscreenDocument = document as FullscreenDocument;
  if (currentFullscreenElement()) {
    await (document.exitFullscreen?.() ?? fullscreenDocument.webkitExitFullscreen?.());
    return;
  }
  const root = document.documentElement as FullscreenElement;
  await (root.requestFullscreen?.() ?? root.webkitRequestFullscreen?.());
}

export function FullscreenCorner() {
  const [isVisible, setIsVisible] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const hideTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const handleChange = () => setIsFullscreen(Boolean(currentFullscreenElement()));
    document.addEventListener("fullscreenchange", handleChange);
    document.addEventListener("webkitfullscreenchange", handleChange);
    return () => {
      document.removeEventListener("fullscreenchange", handleChange);
      document.removeEventListener("webkitfullscreenchange", handleChange);
      if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
    };
  }, []);

  const showForAWhile = () => {
    setIsVisible(true);
    if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
    hideTimerRef.current = window.setTimeout(() => setIsVisible(false), VISIBLE_MS);
  };

  if (!isVisible) {
    return <button type="button" aria-label="Mostrar botão de tela cheia" className="fixed right-0 top-0 z-40 size-16 opacity-0" onClick={showForAWhile} />;
  }

  return (
    <button
      type="button"
      className="fixed right-3 top-3 z-40 flex items-center gap-2 rounded-full bg-black/60 px-4 py-2 text-sm font-semibold text-white shadow-lg backdrop-blur"
      onClick={() => {
        showForAWhile();
        void toggleFullscreen().catch(() => undefined);
      }}
    >
      {isFullscreen ? <MinimizeIcon className="size-4" /> : <MaximizeIcon className="size-4" />}
      {isFullscreen ? "Sair da tela cheia" : "Tela cheia"}
    </button>
  );
}
