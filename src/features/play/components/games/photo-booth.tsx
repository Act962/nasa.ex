"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { QRCodeSVG } from "qrcode.react";
import { CameraOffIcon, ChevronLeftIcon, ChevronRightIcon, RotateCcwIcon, SmartphoneIcon } from "lucide-react";
import { openCameraStream } from "../../lib/camera-choice";
import { mediaUrl } from "../../lib/media-url";
import { photoFramesOf, type PlayGameSettings } from "../../lib/play-settings";
import { drawPhotoEdits, PhotoEditor, type PhotoEdits } from "./photo-editor";
import { roundIdFromPhotoLink, SavePhotoButton } from "../visitor/save-photo-button";

// Foto Totem (spec 0206, RF-4 a RF-6, RF-9): câmera com moldura, contagem 3-2-1, revisão e QR para baixar.
// A foto final (foto + moldura + logo) é montada aqui num canvas e só ela sobe ao servidor.

const JPEG_QUALITY = 0.88;
const OUTPUT_SIZE = { portrait: { width: 1080, height: 1920 }, landscape: { width: 1920, height: 1080 } } as const;
const MAX_HEIGHT_CQH = 74;

type Stage = "starting" | "live" | "countdown" | "review" | "edit" | "sending" | "done" | "no_camera";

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
  phoneEnding,
  screenConsentText,
}: {
  settings: PlayGameSettings;
  /** Envia a foto montada; devolve o link da página da foto (para o QR) ou null se falhou. */
  onUpload: (jpegDataUrl: string, options: { acceptsScreen: boolean }) => Promise<string | null>;
  /** Foto sem cadastro (spec 0215, RF-9): caixinha desmarcada de aparecer na tela, antes de salvar. */
  screenConsentText?: string | null;
  onFinished: () => void;
  /** Celular do visitante (spec 0211): fim no celular, com ou sem a foto e o botão de baixar, em vez do QR. */
  /** `footer`: botões extras do celular (spec 0216: "Minhas fotos", "Tirar outra"). */
  phoneEnding?: { showPhoto: boolean; showDownload: boolean; isOnScreen: () => boolean; footer?: ReactNode };
  /** Prévia do painel: não liga a câmera. */
  isPreview?: boolean;
}) {
  const photo = settings.photo;
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [stage, setStage] = useState<Stage>(isPreview ? "live" : "starting");
  const [count, setCount] = useState<number>(photo.countdownSeconds);
  const stageRef = useRef(stage);
  useEffect(() => {
    stageRef.current = stage;
  }, [stage]);
  /** Foto crua da câmera (sem moldura): a moldura e a edição entram só na montagem final. */
  const [captured, setCaptured] = useState<string | null>(null);
  const [finalPhoto, setFinalPhoto] = useState<string | null>(null);
  /** Foto já montada (com a edição) que não subiu: a próxima tentativa manda a mesma. */
  const [unsentPhoto, setUnsentPhoto] = useState<string | null>(null);
  /** O visitante pode girar entre foto em pé e deitada; começa no formato do jogo. */
  const [orientation, setOrientation] = useState(photo.frameOrientation);
  const frames = photoFramesOf({ ...photo, frameOrientation: orientation });
  // Só gira se houver moldura no outro formato (ou se o jogo não usa moldura): senão a foto sairia sem a marca.
  const canRotate =
    photoFramesOf(photo).length === 0 || photoFramesOf({ ...photo, frameOrientation: photo.frameOrientation === "portrait" ? "landscape" : "portrait" }).length > 0;
  const [frameIndex, setFrameIndex] = useState(0);
  const thumbsRef = useRef<HTMLDivElement | null>(null);
  const [attempts, setAttempts] = useState(0);
  const [photoLink, setPhotoLink] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [acceptsScreen, setAcceptsScreen] = useState(false);
  const size = OUTPUT_SIZE[orientation];
  const frameSource = mediaUrl(frames[Math.min(frameIndex, frames.length - 1)]?.url ?? null);
  const logoSource = photo.logoPosition === "none" ? null : mediaUrl(settings.logoUrl);

  useEffect(() => {
    if (isPreview) return;
    let isCancelled = false;
    if (!navigator.mediaDevices?.getUserMedia) {
      queueMicrotask(() => setStage("no_camera"));
      return;
    }
    openCameraStream(photo.facingMode)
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

  // Celular virado pela pessoa: a foto acompanha (deitada com a moldura horizontal, e volta).
  // Só no toque e só quando ela vira: totem e tablet presos começam no formato do jogo.
  useEffect(() => {
    if (isPreview || !canRotate || !window.matchMedia("(pointer: coarse)").matches) return;
    const landscapeQuery = window.matchMedia("(orientation: landscape)");
    const followDevice = (event: MediaQueryListEvent) => {
      // Depois de tirada, a foto já tem formato: virar o celular não muda a montagem.
      if (stageRef.current !== "live" && stageRef.current !== "starting") return;
      setOrientation(event.matches ? "landscape" : "portrait");
      setFrameIndex(0);
    };
    landscapeQuery.addEventListener("change", followDevice);
    return () => landscapeQuery.removeEventListener("change", followDevice);
  }, [isPreview, canRotate]);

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
    setCaptured(canvas.toDataURL("image/jpeg", 0.95));
    setAttempts((current) => current + 1);
    setStage("review");
  }

  /** Monta a foto final: foto + edição + moldura + logo, nessa ordem (a moldura cobre a edição, RF-5). */
  async function composeFinal(edits: PhotoEdits | null): Promise<string | null> {
    if (!captured) return null;
    const canvas = document.createElement("canvas");
    canvas.width = size.width;
    canvas.height = size.height;
    const context = canvas.getContext("2d");
    if (!context) return null;
    const [photoImage, frameImage, logoImage] = await Promise.all([loadImage(captured), frameSource ? loadImage(frameSource) : null, logoSource ? loadImage(logoSource) : null]);
    if (!photoImage) return null;
    context.drawImage(photoImage, 0, 0, size.width, size.height);
    if (edits) drawPhotoEdits(context, edits, size.width, size.height);
    if (frameImage) context.drawImage(frameImage, 0, 0, size.width, size.height);
    if (logoImage) {
      const logoWidth = size.width * 0.32;
      const logoHeight = (logoImage.height / logoImage.width) * logoWidth;
      const margin = size.width * 0.05;
      const logoTop = photo.logoPosition === "top" ? margin : size.height - logoHeight - margin;
      context.drawImage(logoImage, (size.width - logoWidth) / 2, logoTop, logoWidth, logoHeight);
    }
    try {
      return canvas.toDataURL("image/jpeg", JPEG_QUALITY);
    } catch {
      return null;
    }
  }

  async function send(edits: PhotoEdits | null) {
    setStage("sending");
    const composed = await composeFinal(edits);
    if (!composed) {
      setError("Não deu para montar a foto com a moldura. Confira a moldura no painel.");
      return setStage("review");
    }
    await upload(composed);
  }

  async function upload(composed: string) {
    setStage("sending");
    setFinalPhoto(composed);
    const link = await onUpload(composed, { acceptsScreen: Boolean(screenConsentText) && acceptsScreen });
    if (!link) {
      setUnsentPhoto(composed);
      setError("Não deu para enviar a foto. Tente de novo.");
      return setStage("review");
    }
    streamRef.current?.getTracks().forEach((track) => track.stop());
    setPhotoLink(link);
    setStage("done");
  }

  function confirm() {
    if (!captured) return;
    setError(null);
    if (unsentPhoto) return void upload(unsentPhoto);
    if (photo.allowEdit && !isPreview) return setStage("edit");
    void send(null);
  }

  const aspect = `${size.width} / ${size.height}`;
  const buttonStyle = { backgroundColor: settings.colors.button, color: settings.colors.buttonText };
  const canRetake = attempts < photo.maxAttempts;

  if (stage === "no_camera") {
    return (
      <div className="flex flex-col items-center gap-6 text-center">
        <CameraOffIcon className="size-20 opacity-80" />
        <p className="max-w-md text-2xl font-bold">Este aparelho está sem câmera liberada. Peça ajuda à equipe.</p>
        <p className="max-w-md text-base opacity-80">Equipe: ligue uma webcam e escolha-a nos ajustes do totem, ou use a opção &quot;Celular do visitante&quot; no painel.</p>
        <button type="button" onClick={onFinished} className="rounded-full px-10 py-4 text-xl font-bold" style={buttonStyle}>
          Voltar ao início
        </button>
      </div>
    );
  }

  if (stage === "done" && photoLink && phoneEnding) {
    return (
      <div className="flex flex-col items-center gap-5 px-4 text-center">
        <h2 className="text-3xl font-extrabold">Foto enviada!</h2>
        {phoneEnding.showPhoto && finalPhoto ? <img src={finalPhoto} alt="Sua foto" className="max-h-[55dvh] rounded-2xl shadow-2xl" /> : null}
        {phoneEnding.isOnScreen() ? <p className="text-xl font-semibold">Olhe para o telão: sua foto vai aparecer lá!</p> : null}
        {phoneEnding.showDownload ? (
          (() => {
            const roundId = roundIdFromPhotoLink(photoLink);
            // Um toque para salvar (spec 0216, RF-14); sem id, cai na página da foto como antes.
            return roundId ? (
              <SavePhotoButton roundId={roundId} className="rounded-full px-10 py-4 text-xl font-bold" style={buttonStyle} />
            ) : (
              <a href={photoLink} target="_blank" rel="noreferrer" className="rounded-full px-10 py-4 text-xl font-bold" style={buttonStyle}>
                Baixar foto
              </a>
            );
          })()
        ) : null}
        {phoneEnding.footer}
      </div>
    );
  }

  if (stage === "done" && photoLink) {
    return (
      <div className="flex flex-col items-center gap-5 text-center">
        <h2 className="text-4xl font-extrabold">Sua foto está pronta!</h2>
        {finalPhoto ? <img src={finalPhoto} alt="Sua foto" className="max-h-[min(42cqh,420px)] rounded-2xl shadow-2xl" /> : null}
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

  const widthStyle = `min(94cqw, ${((MAX_HEIGHT_CQH * size.width) / size.height).toFixed(2)}cqh)`;
  const isChoosing = stage === "live" || stage === "starting";

  function selectFrame(nextIndex: number) {
    const index = (nextIndex + frames.length) % frames.length;
    setFrameIndex(index);
    thumbsRef.current?.children[index]?.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
  }

  function rotate() {
    setOrientation((current) => (current === "portrait" ? "landscape" : "portrait"));
    setFrameIndex(0);
  }

  if (stage === "edit" && captured) {
    return <PhotoEditor photoDataUrl={captured} frameSource={frameSource} aspect={aspect} widthStyle={`min(90cqw, ${((58 * size.width) / size.height).toFixed(2)}cqh)`} editSeconds={photo.editSeconds} buttonStyle={buttonStyle} onDone={(edits) => void send(edits)} />;
  }

  return (
    <div className="flex w-full flex-col items-center gap-5">
      <div
        className="relative overflow-hidden rounded-3xl bg-black shadow-2xl"
        style={{ aspectRatio: aspect, width: widthStyle }}
      >
        {isPreview ? (
          <div className="absolute inset-0 bg-gradient-to-br from-slate-700 to-slate-900" />
        ) : (
          // Sempre montado: ao "tirar de novo", a câmera continua no mesmo elemento.
          <video ref={videoRef} muted playsInline className="absolute inset-0 size-full object-cover" style={photo.isMirrored ? { transform: "scaleX(-1)" } : undefined} />
        )}
        {(stage === "review" || stage === "sending") && captured ? <img src={unsentPhoto ?? captured} alt="Prévia da foto" className="absolute inset-0 size-full object-cover" /> : null}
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
        {isChoosing && canRotate ? (
          <button
            type="button"
            onClick={rotate}
            aria-label={orientation === "portrait" ? "Girar para foto deitada" : "Girar para foto em pé"}
            className="absolute right-3 top-3 z-10 grid size-12 place-items-center rounded-full bg-black/55 text-white shadow-lg backdrop-blur active:scale-95"
          >
            <SmartphoneIcon className={`size-6 transition-transform duration-300 ${orientation === "landscape" ? "rotate-90" : ""}`} />
          </button>
        ) : null}
        {isChoosing && frames.length > 1 ? (
          <div className="absolute inset-x-0 bottom-0 z-10 space-y-1 bg-gradient-to-t from-black/70 via-black/35 to-transparent px-2 pb-2 pt-5 text-center text-white">
            <p className="text-sm font-bold drop-shadow">Escolha sua moldura</p>
            <div className="flex items-center justify-center gap-1">
              <button type="button" onClick={() => selectFrame(frameIndex - 1)} aria-label="Moldura anterior" className="grid size-8 shrink-0 place-items-center rounded-full bg-white/20 active:scale-95">
                <ChevronLeftIcon className="size-5" />
              </button>
              <div ref={thumbsRef} className="flex min-w-0 gap-2 overflow-x-auto px-1 [scrollbar-width:none]">
                {frames.map((frame, index) => (
                  <button
                    key={frame.id}
                    type="button"
                    onClick={() => selectFrame(index)}
                    aria-label={`Moldura ${frame.name}`}
                    className={`relative shrink-0 overflow-hidden rounded-[3px] border-2 bg-slate-800 ${index === frameIndex ? "border-white" : "border-transparent opacity-70"}`}
                    style={{ aspectRatio: aspect, height: orientation === "portrait" ? "min(7cqh, 60px)" : "min(5cqh, 44px)" }}
                  >
                    <img src={mediaUrl(frame.url) ?? ""} alt="" className="absolute inset-0 size-full" />
                  </button>
                ))}
              </div>
              <button type="button" onClick={() => selectFrame(frameIndex + 1)} aria-label="Próxima moldura" className="grid size-8 shrink-0 place-items-center rounded-full bg-white/20 active:scale-95">
                <ChevronRightIcon className="size-5" />
              </button>
            </div>
          </div>
        ) : null}
      </div>

      {error ? <p className="rounded-xl bg-red-600/90 px-4 py-2 text-lg font-semibold text-white">{error}</p> : null}

      {stage === "live" || stage === "starting" ? (
        <button
          type="button"
          disabled={stage !== "live" || isPreview}
          onClick={() => {
            setError(null);
            setCount(photo.countdownSeconds);
            setStage("countdown");
          }}
          className="rounded-full px-12 py-5 text-2xl font-extrabold shadow-lg active:scale-[0.98] disabled:opacity-60"
          style={buttonStyle}
        >
          Tirar foto
        </button>
      ) : null}

      {(stage === "review" || stage === "sending") && screenConsentText ? (
        <label className="flex max-w-md cursor-pointer items-start gap-3 rounded-2xl bg-black/35 px-4 py-3 text-left text-base">
          <input type="checkbox" checked={acceptsScreen} onChange={(event) => setAcceptsScreen(event.target.checked)} className="mt-1 size-5 shrink-0 accent-current" />
          <span>{screenConsentText}</span>
        </label>
      ) : null}

      {stage === "review" || stage === "sending" ? (
        <div className="flex flex-wrap items-center justify-center gap-3">
          {canRetake ? (
            <button
              type="button"
              disabled={stage === "sending"}
              onClick={() => {
                setCaptured(null);
                setUnsentPhoto(null);
                setError(null);
                setStage("live");
              }}
              className="flex items-center gap-2 rounded-full border-2 border-white/80 px-8 py-4 text-xl font-bold disabled:opacity-60"
            >
              <RotateCcwIcon className="size-5" /> Tirar de novo
            </button>
          ) : null}
          <button type="button" disabled={stage === "sending"} onClick={confirm} className="rounded-full px-10 py-4 text-xl font-extrabold shadow-lg disabled:opacity-60" style={buttonStyle}>
            {stage === "sending" ? "Enviando…" : unsentPhoto ? "Enviar de novo" : photo.allowEdit && !isPreview ? "Usar e enfeitar" : "Usar esta foto"}
          </button>
        </div>
      ) : null}
    </div>
  );
}
