"use client";

import { useEffect, useMemo, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { useTotemSlideshow, useVisitorScreen } from "../../hooks/use-play-totem";
import type { PlayGameSettings } from "../../lib/play-settings";
import { photoTransitionClass } from "../../lib/photo-transitions";

// Telão do Foto Totem em "Celular do visitante" (spec 0211, seção 3.2): QR que muda a cada 2 minutos
// e as fotos dos visitantes, uma de cada vez, pelo tempo configurado. Parado, passa o slide das fotos
// aprovadas com o QR no canto (spec 0216, RF-1 a RF-3).

type ScreenPhoto = { roundId: string; playedAt: Date | string | null; imageUrl: string; photoPagePath: string | null };

export function VisitorPhotoScreen({ gameId, deviceToken, settings, hideSignal, idleSeconds }: { gameId: string; deviceToken: string; settings: PlayGameSettings; hideSignal: number; idleSeconds: number }) {
  const [since, setSince] = useState<string | null>(null);
  const { slideshow } = settings.photo;
  const [isSlideTime, setIsSlideTime] = useState(false);
  const [slideIndex, setSlideIndex] = useState(0);
  const [queue, setQueue] = useState<ScreenPhoto[]>([]);
  const [current, setCurrent] = useState<ScreenPhoto | null>(null);
  const { data } = useVisitorScreen(gameId, deviceToken, since);

  // Fotos novas entram no fim da fila; o "desde" avança para não pedir as mesmas de novo.
  useEffect(() => {
    if (!data) return;
    if (!since) {
      queueMicrotask(() => setSince(new Date(data.serverTime).toISOString()));
      return;
    }
    if (!data.photos.length) return;
    const last = data.photos[data.photos.length - 1];
    queueMicrotask(() => {
      setQueue((existing) => [...existing, ...data.photos.filter((photo) => !existing.some((item) => item.roundId === photo.roundId))]);
      if (last.playedAt) setSince(new Date(last.playedAt).toISOString());
    });
  }, [data, since]);

  useEffect(() => {
    if (current || queue.length === 0) return;
    queueMicrotask(() => {
      setCurrent(queue[0]);
      setQueue((existing) => existing.slice(1));
    });
  }, [current, queue]);

  useEffect(() => {
    if (!current) return;
    const timer = window.setTimeout(() => setCurrent(null), settings.photo.screenSeconds * 1000);
    return () => window.clearTimeout(timer);
  }, [current, settings.photo.screenSeconds]);

  // "Esconder a foto do telão" pela engrenagem (RF-8).
  useEffect(() => {
    if (hideSignal === 0) return;
    queueMicrotask(() => setCurrent(null));
  }, [hideSignal]);

  // Slide depois de um tempo sem foto nova (o mesmo descanso do jogo); foto nova pausa o slide.
  useEffect(() => {
    if (!slideshow.isEnabled || current) {
      queueMicrotask(() => setIsSlideTime(false));
      return;
    }
    const timer = window.setTimeout(() => setIsSlideTime(true), Math.max(10, idleSeconds) * 1000);
    return () => window.clearTimeout(timer);
  }, [slideshow.isEnabled, current, idleSeconds]);

  const { data: slideData } = useTotemSlideshow(gameId, deviceToken, slideshow.isEnabled, isSlideTime ? slideshow.seconds * 1000 : 60_000);
  const slidePhotos = slideData?.photos ?? [];

  useEffect(() => {
    if (!isSlideTime || slidePhotos.length < 2) return;
    const timer = window.setInterval(() => setSlideIndex((index) => (index + 1) % slidePhotos.length), slideshow.seconds * 1000);
    return () => window.clearInterval(timer);
  }, [isSlideTime, slidePhotos.length, slideshow.seconds]);

  const joinUrl = useMemo(() => (data ? `${window.location.origin}/foto-celular/${gameId}?p=${encodeURIComponent(data.pass)}` : null), [data, gameId]);
  const buttonStyle = { backgroundColor: settings.colors.button, color: settings.colors.buttonText };

  if (current) {
    return (
      <div className="flex w-full flex-col items-center gap-4">
        <img
          key={current.roundId}
          src={current.imageUrl}
          alt="Foto de um visitante"
          className={`${current.photoPagePath ? "max-h-[74cqh]" : "max-h-[92cqh]"} max-w-[96cqw] rounded-3xl object-contain shadow-2xl ${photoTransitionClass(settings.photo.transition)}`}
        />
        {current.photoPagePath ? (
          <div className="flex items-center gap-4 rounded-2xl bg-white/90 p-3 text-slate-900">
            <QRCodeSVG value={`${window.location.origin}${current.photoPagePath}`} size={120} />
            <p className="max-w-[14rem] text-left text-lg font-semibold">Aponte a câmera para baixar a sua foto</p>
          </div>
        ) : null}
      </div>
    );
  }

  if (isSlideTime && slidePhotos.length > 0) {
    const slide = slidePhotos[slideIndex % slidePhotos.length];
    return (
      <div className="relative flex w-full flex-1 items-center justify-center" data-testid="visitor-slideshow">
        <img
          key={slide.roundId}
          src={slide.imageUrl}
          alt="Foto de um visitante"
          className={`max-h-[92cqh] max-w-[96cqw] rounded-3xl object-contain shadow-2xl ${photoTransitionClass(settings.photo.transition)}`}
        />
        {joinUrl ? (
          <div className="absolute bottom-2 right-2 flex items-center gap-3 rounded-2xl bg-white/95 p-2.5 text-slate-900 shadow-2xl">
            <QRCodeSVG value={joinUrl} size={110} />
            <p className="max-w-[9rem] text-left text-sm font-bold leading-tight">Tire a sua foto: aponte a câmera do celular</p>
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center gap-6 text-center">
      <h1 className="text-4xl font-extrabold md:text-6xl">{settings.texts.title}</h1>
      {joinUrl ? (
        <div className="rounded-3xl bg-white p-5 shadow-2xl">
          <QRCodeSVG value={joinUrl} size={280} />
        </div>
      ) : (
        <p className="text-xl opacity-80">Preparando o QR…</p>
      )}
      <p className="rounded-full px-8 py-3 text-2xl font-bold" style={buttonStyle}>
        Aponte a câmera do seu celular para tirar sua foto
      </p>
    </div>
  );
}
