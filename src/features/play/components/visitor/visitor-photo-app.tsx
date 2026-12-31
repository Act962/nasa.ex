"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ImagesIcon } from "lucide-react";
import { useVisitorPhotoGame, useVisitorPhotoStart, useVisitorPhotoUpload } from "../../hooks/use-play-visitor-photo";
import { photoShowsOn } from "../../lib/play-settings";
import { ensureVisitorKey, resetVisitorKey } from "../../lib/visitor-key-storage";
import { GameStage } from "../game-stage";
import { PhotoBooth } from "../games/photo-booth";
import { TotemMessage } from "../totem/totem-app";
import { QuickRegistration, type QuickRegistrationPayload } from "../totem/quick-registration";

// Celular do visitante no Foto Totem (spec 0211, seção 3.2): cadastro rápido, foto com moldura e envio para o telão.
// Quem já se cadastrou neste navegador vai direto para a câmera e tem "Minhas fotos" (spec 0216).

type Screen = "quick" | "camera";

export function VisitorPhotoApp({ gameId }: { gameId: string }) {
  const pass = useSearchParams().get("p") ?? "";
  const [visitorKey, setVisitorKey] = useState<string | null>(null);
  useEffect(() => {
    queueMicrotask(() => setVisitorKey(ensureVisitorKey(gameId)));
  }, [gameId]);
  const { data, isLoading } = useVisitorPhotoGame(gameId, pass, visitorKey);
  const [isReturningSkipped, setIsReturningSkipped] = useState(false);
  const start = useVisitorPhotoStart();
  const upload = useVisitorPhotoUpload();
  const [screen, setScreen] = useState<Screen>("quick");
  const [round, setRound] = useState<{ roundId: string; accessToken: string } | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [clientRoundId, setClientRoundId] = useState(() => crypto.randomUUID());
  const isOnScreenRef = useRef(false);

  if (!pass) return <TotemMessage title="Leia o QR do totem" subtitle="Aponte a câmera do celular para o QR que aparece no totem do evento." />;
  if (isLoading || !data) return <TotemMessage title="Carregando…" />;
  if (data.kind === "error") return <TotemMessage title={data.reason === "expired" ? "QR vencido" : "Indisponível"} subtitle={data.message} />;

  const { settings } = data.game;
  const photo = settings.photo;

  const isReturning = data.visitor.isKnown && data.game.hasRegistration && !isReturningSkipped;

  const handleRegister = (payload: QuickRegistrationPayload | null, reuseRegistration = false) => {
    setMessage(null);
    start.mutate(
      {
        gameId,
        pass,
        clientRoundId,
        visitorKey: visitorKey ?? undefined,
        reuseRegistration,
        quick: payload ? { ...payload, email: payload.email ?? null, acceptsImage: Boolean(payload.acceptsImage), acceptsScreen: Boolean(payload.acceptsScreen) } : null,
      },
      {
        onSuccess: (result) => {
          if (result.kind === "needs_registration") {
            setIsReturningSkipped(true);
            return;
          }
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

  const handleNotMe = () => {
    setVisitorKey(resetVisitorKey(gameId));
    // Outra pessoa: jogada nova, senão o servidor devolveria a jogada de quem saiu.
    setClientRoundId(crypto.randomUUID());
    setIsReturningSkipped(true);
    setRound(null);
    setScreen("quick");
  };

  const myPhotosLink = (
    <Link href={`/foto-celular/${gameId}/minhas`} className="inline-flex items-center gap-2 rounded-full bg-white/15 px-6 py-3 text-base font-semibold backdrop-blur">
      <ImagesIcon className="size-5" /> Minhas fotos
    </Link>
  );

  return (
    <GameStage settings={settings} className="min-h-dvh w-full select-none" isPageScroll>
      <div className="flex w-full flex-1 flex-col items-center justify-center gap-6 px-4 py-8 text-center">
        <h1 className="text-3xl font-extrabold">{settings.texts.title}</h1>
        {message ? <p className="rounded-xl bg-red-600/90 px-4 py-2 text-base font-semibold text-white">{message}</p> : null}
        {screen === "quick" && isReturning ? (
          // Já se cadastrou neste celular (spec 0216, RF-5): reaproveita o cadastro e abre a câmera.
          <StartWithoutRegistration isStarting={start.isPending} hasFailed={Boolean(message)} onStart={() => handleRegister(null, true)} />
        ) : screen === "quick" && !data.game.hasRegistration ? (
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
              footer: myPhotosLink,
            }}
          />
        )}
        {screen === "camera" ? (
          <div className="flex flex-col items-center gap-3">
            {data.visitor.photoCount > 0 ? myPhotosLink : null}
            {data.game.hasRegistration && data.visitor.isKnown && !isReturningSkipped ? (
              <button type="button" onClick={handleNotMe} className="text-sm underline opacity-80">
                {data.visitor.firstName ? `Não é ${data.visitor.firstName}? Fazer outro cadastro` : "Não é você? Fazer outro cadastro"}
              </button>
            ) : null}
          </div>
        ) : null}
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
