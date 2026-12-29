"use client";

import { useEffect, useRef, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { CameraOffIcon, RotateCcwIcon } from "lucide-react";
import { mediaUrl } from "../../lib/media-url";
import type { PlayGameSettings } from "../../lib/play-settings";

// Foto Totem (spec 0206, RF-4 a RF-6, RF-9): câmera com moldura, contagem 3-2-1, revisão e QR para baixar.
// A foto final (foto + moldura + logo) é montada aqui num canvas e só ela sobe ao servidor.

const COUNTDOWN_SECONDS = 3;
const JPEG_QUALITY = 0.88;
const OUTPUT_SIZE = { portrait: { width: 1080, height: 1920 }, landscape: { width: 1920, height: 1080 } } as const;
const MAX_HEIGHT_CQH = 62;

type Stage = "starting" | "live" | "countdown" | "review" | "sending" | "done" | "no_camera";

function loadImage(source: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const image = new Image();
    // Sem isso o canvas fica "sujo" e o toDataURL falha com imagem do R2.
    image.crossOrigin = "anonymous";
    image.onload = () => resolve(image);
    image.onerror = () => resolve(null);
    image.src = source;
  });
}

function drawCover(context: CanvasRenderingContext2D, source: CanvasImageSource, sourceWidth: number, sourceHeight: number, width: number, height: number, isMirrored: boolean) {
  const scale = Math.max(width / sourceWidth, height / sourceHeight);
  const drawWidth = sourceWidth * scale;
  const drawHeight = sourceHeight * scale;
  context.save();
  if (isMirrored) {
    context.translate(width, 0);
    context.scale(-1, 1);
  }
  context.drawImage(source, (width - drawWidth) / 2, (height - drawHeight) / 2, drawWidth, drawHeight);
  context.restore();
}

export function PhotoBooth({
  settings,
  onUpload,
  onFinished,
  isPreview = false,
}: {
  settings: PlayGameSettings;
  /** Envia a foto montada; devolve o link da página da foto (para o QR) ou null se falhou. */
  onUpload: (jpegDataUrl: string) => Promise<string | null>;
  onFinished: () => void;
  /** Prévia do painel: não liga a câmera. */
  isPreview?: boolean;
}) {
  const photo = settings.photo;
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [stage, setStage] = useState<Stage>(isPreview ? "live" : "starting");
  const [count, setCount] = useState(COUNTDOWN_SECONDS);
  const [captured, setCaptured] = useState<string | null>(null);
  const [attempts, setAttempts] = useState(0);
  const [photoLink, setPhotoLink] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const size = OUTPUT_SIZE[photo.frameOrientation];
  const frameSource = mediaUrl(photo.frameUrl);
  const logoSource = photo.logoPosition === "none" ? null : mediaUrl(settings.logoUrl);

  useEffect(() => {
    if (isPreview) return;
    let isCancelled = false;
    if (!navigator.mediaDevices?.getUserMedia) {
      queueMicrotask(() => setStage("no_camera"));
      return;
    }
    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: photo.facingMode, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false })
      .then((stream) => {
        if (isCancelled) return stream.getTracks().forEach((track) => track.stop());
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play().catch(() => undefined);
        }
        setStage("live");
      })
      .catch(() => !isCancelled && setStage("no_camera"));
    return () => {
      isCancelled = true;
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    };
  }, [isPreview, photo.facingMode]);

  useEffect(() => {
    if (stage !== "countdown") return;
    if (count === 0) {
      void capture();
      return;
    }
    const timer = window.setTimeout(() => setCount((current) => current - 1), 1000);
    return () => window.clearTimeout(timer);
    // capture é estável para este ciclo; incluir causaria recontagem.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage, count]);

  async function capture() {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return setStage("live");
    const canvas = document.createElement("canvas");
    canvas.width = size.width;
    canvas.height = size.height;
    const context = canvas.getContext("2d");
    if (!context) return setStage("live");
    drawCover(context, video, video.videoWidth, video.videoHeight, size.width, size.height, photo.isMirrored);
    const [frameImage, logoImage] = await Promise.all([frameSource ? loadImage(frameSource) : null, logoSource ? loadImage(logoSource) : null]);
    if (frameImage) context.drawImage(frameImage, 0, 0, size.width, size.height);
    if (logoImage) {
      const logoWidth = size.width * 0.32;
      const logoHeight = (logoImage.height / logoImage.width) * logoWidth;
      const margin = size.width * 0.05;
      const logoTop = photo.logoPosition === "top" ? margin : size.height - logoHeight - margin;
      context.drawImage(logoImage, (size.width - logoWidth) / 2, logoTop, logoWidth, logoHeight);
    }
    try {
      setCaptured(canvas.toDataURL("image/jpeg", JPEG_QUALITY));
      setAttempts((current) => current + 1);
      setStage("review");
    } catch {
      setError("Não deu para montar a foto com a moldura. Confira a moldura no painel.");
      setStage("live");
    }
  }

  async function confirm() {
    if (!captured) return;
    setStage("sending");
    const link = await onUpload(captured);
    if (!link) {
      setError("Não deu para enviar a foto. Tente de novo.");
      return setStage("review");
    }
    streamRef.current?.getTracks().forEach((track) => track.stop());
    setPhotoLink(link);
    setStage("done");
  }

  const aspect = `${size.width} / ${size.height}`;
  const buttonStyle = { backgroundColor: settings.colors.button, color: settings.colors.buttonText };
  const canRetake = attempts < photo.maxAttempts;

  if (stage === "no_camera") {
    return (
      <div className="flex flex-col items-center gap-6 text-center">
        <CameraOffIcon className="size-20 opacity-80" />
        <p className="max-w-md text-2xl font-bold">Este totem não tem câmera liberada. Peça ajuda à equipe.</p>
        <button type="button" onClick={onFinished} className="rounded-full px-10 py-4 text-xl font-bold" style={buttonStyle}>
          Voltar ao início
        </button>
      </div>
    );
  }

  if (stage === "done" && photoLink) {
    return (
      <div className="flex flex-col items-center gap-5 text-center">
        <h2 className="text-4xl font-extrabold">Sua foto está pronta!</h2>
        {captured ? <img src={captured} alt="Sua foto" className="max-h-[min(42cqh,420px)] rounded-2xl shadow-2xl" /> : null}
        <div className="rounded-2xl bg-white p-3">
          <QRCodeSVG value={photoLink} size={180} />
        </div>
        <p className="text-xl opacity-90">Aponte a câmera do celular para baixar.</p>
        <button type="button" onClick={onFinished} className="rounded-full px-10 py-4 text-xl font-bold" style={buttonStyle}>
          Concluir
        </button>
      </div>
    );
  }

  return (
    <div className="flex w-full flex-col items-center gap-5">
      <div
        className="relative overflow-hidden rounded-3xl bg-black shadow-2xl"
        style={{ aspectRatio: aspect, width: `min(88cqw, ${((MAX_HEIGHT_CQH * size.width) / size.height).toFixed(2)}cqh)` }}
      >
        {isPreview ? (
          <div className="absolute inset-0 bg-gradient-to-br from-slate-700 to-slate-900" />
        ) : (
          // Sempre montado: ao "tirar de novo", a câmera continua no mesmo elemento.
          <video ref={videoRef} muted playsInline className="absolute inset-0 size-full object-cover" style={photo.isMirrored ? { transform: "scaleX(-1)" } : undefined} />
        )}
        {frameSource ? <img src={frameSource} alt="" className="pointer-events-none absolute inset-0 size-full" /> : null}
        {logoSource ? (
          <img src={logoSource} alt="" className={`pointer-events-none absolute left-1/2 w-[32%] -translate-x-1/2 ${photo.logoPosition === "top" ? "top-[5%]" : "bottom-[5%]"}`} />
        ) : null}
        {stage === "countdown" ? (
          <div className="absolute inset-0 grid place-items-center bg-black/25">
            <span key={count} className="animate-in zoom-in-50 fade-in text-[min(40cqmin,220px)] font-black text-white drop-shadow-2xl duration-300">
              {count === 0 ? "📸" : count}
            </span>
          </div>
        ) : null}
        {stage === "starting" ? <div className="absolute inset-0 grid place-items-center text-xl text-white/80">Ligando a câmera…</div> : null}
        {(stage === "review" || stage === "sending") && captured ? <img src={captured} alt="Prévia da foto" className="absolute inset-0 size-full object-cover" /> : null}
      </div>

      {error ? <p className="rounded-xl bg-red-600/90 px-4 py-2 text-lg font-semibold text-white">{error}</p> : null}

      {stage === "live" || stage === "starting" ? (
        <button
          type="button"
          disabled={stage !== "live" || isPreview}
          onClick={() => {
            setError(null);
            setCount(COUNTDOWN_SECONDS);
            setStage("countdown");
          }}
          className="rounded-full px-12 py-5 text-2xl font-extrabold shadow-lg active:scale-[0.98] disabled:opacity-60"
          style={buttonStyle}
        >
          Tirar foto
        </button>
      ) : null}

      {stage === "review" || stage === "sending" ? (
        <div className="flex flex-wrap items-center justify-center gap-3">
          {canRetake ? (
            <button
              type="button"
              disabled={stage === "sending"}
              onClick={() => {
                setCaptured(null);
                setError(null);
                setStage("live");
              }}
              className="flex items-center gap-2 rounded-full border-2 border-white/80 px-8 py-4 text-xl font-bold disabled:opacity-60"
            >
              <RotateCcwIcon className="size-5" /> Tirar de novo
            </button>
          ) : null}
          <button type="button" disabled={stage === "sending"} onClick={() => void confirm()} className="rounded-full px-10 py-4 text-xl font-extrabold shadow-lg disabled:opacity-60" style={buttonStyle}>
            {stage === "sending" ? "Enviando…" : "Usar esta foto"}
          </button>
        </div>
      ) : null}
    </div>
  );
}
