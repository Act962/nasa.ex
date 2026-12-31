"use client";

import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useVisitorPhotoGame, useVisitorPhotoStart, useVisitorPhotoUpload } from "../../hooks/use-play-visitor-photo";
import { photoShowsOn } from "../../lib/play-settings";
import { GameStage } from "../game-stage";
import { PhotoBooth } from "../games/photo-booth";
import { TotemMessage } from "../totem/totem-app";
import { QuickRegistration, type QuickRegistrationPayload } from "../totem/quick-registration";

// Celular do visitante no Foto Totem (spec 0211, seção 3.2): cadastro rápido, foto com moldura e envio para o telão.

type Screen = "quick" | "camera";

export function VisitorPhotoApp({ gameId }: { gameId: string }) {
  const pass = useSearchParams().get("p") ?? "";
  const { data, isLoading } = useVisitorPhotoGame(gameId, pass);
  const start = useVisitorPhotoStart();
  const upload = useVisitorPhotoUpload();
  const [screen, setScreen] = useState<Screen>("quick");
  const [round, setRound] = useState<{ roundId: string; accessToken: string } | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [clientRoundId] = useState(() => crypto.randomUUID());
  const isOnScreenRef = useRef(false);

  if (!pass) return <TotemMessage title="Leia o QR do totem" subtitle="Aponte a câmera do celular para o QR que aparece no totem do evento." />;
  if (isLoading || !data) return <TotemMessage title="Carregando…" />;
  if (data.kind === "error") return <TotemMessage title={data.reason === "expired" ? "QR vencido" : "Indisponível"} subtitle={data.message} />;

  const { settings } = data.game;
  const photo = settings.photo;

  const handleRegister = (payload: QuickRegistrationPayload | null) => {
    setMessage(null);
    start.mutate(
      {
        gameId,
        pass,
        clientRoundId,
        quick: payload ? { ...payload, email: payload.email ?? null, acceptsImage: Boolean(payload.acceptsImage), acceptsScreen: Boolean(payload.acceptsScreen) } : null,
      },
      {
        onSuccess: (result) => {
          if (result.kind === "registered") {
            setRound({ roundId: result.roundId, accessToken: result.accessToken });
            setScreen("camera");
            return;
          }
          setMessage("message" in result && typeof result.message === "string" ? result.message : "Não deu para continuar. Leia o QR de novo.");
        },
        onError: (error) => setMessage(error.message),
      },
    );
  };

  const handleUpload = async (jpegDataUrl: string, options: { acceptsScreen: boolean }): Promise<string | null> => {
    if (!round) return null;
    try {
      const result = await upload.mutateAsync({ gameId, roundId: round.roundId, accessToken: round.accessToken, photo: jpegDataUrl, acceptsScreen: options.acceptsScreen });
      if (result.kind !== "saved") {
        setMessage(result.message);
        return null;
      }
      isOnScreenRef.current = result.isOnScreen && photoShowsOn(photo.showResultOn, "SCREEN");
      return `${window.location.origin}${result.photoPagePath}`;
    } catch {
      return null;
    }
  };

  return (
    <GameStage settings={settings} className="min-h-dvh w-full select-none" isPageScroll>
      <div className="flex w-full flex-1 flex-col items-center justify-center gap-6 px-4 py-8 text-center">
        <h1 className="text-3xl font-extrabold">{settings.texts.title}</h1>
        {message ? <p className="rounded-xl bg-red-600/90 px-4 py-2 text-base font-semibold text-white">{message}</p> : null}
        {screen === "quick" && !data.game.hasRegistration ? (
          // Sem cadastro (spec 0215, RF-8): direto para a câmera, sem nome nem telefone.
          <StartWithoutRegistration isStarting={start.isPending} hasFailed={Boolean(message)} onStart={() => handleRegister(null)} />
        ) : screen === "quick" ? (
          <QuickRegistration settings={settings} isSubmitting={start.isPending} imageConsentText={`${photo.imageConsentText} A foto pode aparecer no telão do evento.`} onSubmit={handleRegister} />
        ) : (
          <PhotoBooth
            settings={settings}
            screenConsentText={!data.game.hasRegistration && (photo.slideshow.isEnabled || photoShowsOn(photo.showResultOn, "SCREEN")) ? photo.screenConsentText : null}
            onUpload={handleUpload}
            onFinished={() => undefined}
            phoneEnding={{
              showPhoto: photoShowsOn(photo.showResultOn, "PHONE"),
              showDownload: photoShowsOn(photo.downloadOn, "PHONE"),
              isOnScreen: () => isOnScreenRef.current,
            }}
          />
        )}
      </div>
    </GameStage>
  );
}

function StartWithoutRegistration({ isStarting, hasFailed, onStart }: { isStarting: boolean; hasFailed: boolean; onStart: () => void }) {
  const onStartRef = useRef(onStart);
  useEffect(() => {
    onStartRef.current = onStart;
  });
  useEffect(() => {
    onStartRef.current();
  }, []);
  if (!hasFailed) return <p className="text-lg opacity-80">{isStarting ? "Abrindo a câmera…" : "Preparando…"}</p>;
  return (
    <button type="button" onClick={onStart} disabled={isStarting} className="rounded-full bg-white px-8 py-3 text-lg font-bold text-black disabled:opacity-60">
      Tentar de novo
    </button>
  );
}
