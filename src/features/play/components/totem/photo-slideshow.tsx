"use client";

import { useEffect, useState } from "react";
import { useTotemSlideshow } from "../../hooks/use-play-totem";
import type { PlayGameSettings } from "../../lib/play-settings";

// Slide das fotos com o totem parado (spec 0213, RF-7). Qualquer toque volta à tela inicial.

export function PhotoSlideshowOverlay({ gameId, deviceToken, settings, isActive, idleSeconds }: { gameId: string; deviceToken: string; settings: PlayGameSettings; isActive: boolean; idleSeconds: number }) {
  // Mesmo tempo de descanso do jogo (spec 0213, 3.3).
  const idleMs = Math.max(10, idleSeconds) * 1000;
  const { slideshow } = settings.photo;
  const isEnabled = isActive && slideshow.isEnabled;
  const [isShowing, setIsShowing] = useState(false);
  const { data } = useTotemSlideshow(gameId, deviceToken, isEnabled, isShowing ? slideshow.seconds * 1000 : undefined);
  const photos = data?.photos ?? [];
  const [index, setIndex] = useState(0);

  // Parado na tela inicial: depois de um tempo sem toque, começa o slide.
  useEffect(() => {
    if (!isEnabled) return;
    let timer = window.setTimeout(() => setIsShowing(true), idleMs);
    const restart = () => {
      setIsShowing(false);
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setIsShowing(true), idleMs);
    };
    window.addEventListener("pointerdown", restart);
    window.addEventListener("keydown", restart);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("pointerdown", restart);
      window.removeEventListener("keydown", restart);
    };
  }, [isEnabled, idleMs]);

  useEffect(() => {
    if (!isShowing || photos.length < 2) return;
    const timer = window.setInterval(() => setIndex((current) => (current + 1) % photos.length), slideshow.seconds * 1000);
    return () => window.clearInterval(timer);
  }, [isShowing, photos.length, slideshow.seconds]);

  if (!isEnabled || !isShowing || photos.length === 0) return null;
  const photo = photos[index % photos.length];
  return (
    <div className="absolute inset-0 z-30 flex flex-col items-center justify-center gap-6 bg-black/90 p-6" data-testid="photo-slideshow">
      <img key={photo.roundId} src={photo.imageUrl} alt="Foto tirada no totem" className="animate-in fade-in max-h-[78%] max-w-full rounded-3xl object-contain shadow-2xl duration-700" />
      <span className="animate-pulse rounded-full px-12 py-5 text-3xl font-extrabold shadow-2xl" style={{ backgroundColor: settings.colors.button, color: settings.colors.buttonText }}>
        {settings.texts.startButton}
      </span>
      <span className="text-sm text-white/60">
        {(index % photos.length) + 1} de {photos.length}
      </span>
    </div>
  );
}
