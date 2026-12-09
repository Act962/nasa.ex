"use client";

import { useEffect, useState } from "react";
import {
  CheckIcon,
  ChevronDownIcon,
  MinusIcon,
  PauseIcon,
  PencilIcon,
  PlayIcon,
  PlusIcon,
  RotateCcwIcon,
  SettingsIcon,
  SwitchCameraIcon,
  Trash2Icon,
  XIcon,
} from "lucide-react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { OrbitaSpinner } from "@/components/orbita-spinner";
import { cn } from "@/lib/utils";
import { useHideOrbitDock } from "@/components/orbit-dock/orbit-dock-store";
import { TeleprompterText } from "./teleprompter-text";
import { TeleprompterSettingsPanel } from "./teleprompter-settings-panel";
import { useCameraRecorder } from "./use-camera-recorder";
import {
  SPEED_MAX,
  SPEED_MIN,
  useTeleprompterSettings,
} from "./use-teleprompter-settings";

// Gravador com teleprompter do Planner (spec 0177, Fase 1). As tomadas ficam só
// no aparelho; só a escolhida sobe, pelo onUseVideo (RF-8/RF-9).

interface TeleprompterRecorderProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  text: string;
  /** Sem ele, o ajuste do texto vale só para esta gravação. */
  onSaveText?: (text: string) => void;
  onUseVideo: (file: File, durationSeconds: number) => Promise<void>;
}

export function TeleprompterRecorder({
  open,
  onOpenChange,
  text,
  onSaveText,
  onUseVideo,
}: TeleprompterRecorderProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        className="h-[100dvh] max-h-none w-screen max-w-none overflow-hidden rounded-none border-0 bg-black p-0 sm:max-w-none"
        onInteractOutside={(event) => event.preventDefault()}
      >
        <DialogTitle className="sr-only">
          Gravar vídeo com teleprompter
        </DialogTitle>
        {open && (
          <RecorderScreen
            text={text}
            onSaveText={onSaveText}
            onUseVideo={onUseVideo}
            onClose={() => onOpenChange(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

type Panel = "none" | "settings" | "edit";

function RecorderScreen({
  text,
  onSaveText,
  onUseVideo,
  onClose,
}: Omit<TeleprompterRecorderProps, "open" | "onOpenChange"> & {
  onClose: () => void;
}) {
  const { camera, countdownSeconds, speed, set } = useTeleprompterSettings();
  const recorder = useCameraRecorder(camera);
  // No celular, o dock e o orb do Astro ficariam por cima dos botões de gravação.
  useHideOrbitDock();
  const { startStream, startRecording } = recorder;

  const [scriptText, setScriptText] = useState(text);
  const [draftText, setDraftText] = useState(text);
  const [panel, setPanel] = useState<Panel>(text.trim() ? "none" : "edit");
  const [isScrolling, setIsScrolling] = useState(false);
  const [restartKey, setRestartKey] = useState(0);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [isUploading, setIsUploading] = useState(false);

  useEffect(() => {
    void startStream();
  }, [startStream]);

  useEffect(() => {
    if (countdown === null) return;
    if (countdown === 0) {
      setCountdown(null);
      startRecording();
      setRestartKey((key) => key + 1);
      setIsScrolling(true);
      return;
    }
    const timeout = setTimeout(() => setCountdown(countdown - 1), 1000);
    return () => clearTimeout(timeout);
  }, [countdown, startRecording]);

  useEffect(() => {
    if (!recorder.isRecording) setIsScrolling(false);
  }, [recorder.isRecording]);

  const handleRecordPress = () => {
    setPanel("none");
    if (recorder.isRecording) {
      recorder.stopRecording();
      return;
    }
    setCountdown(countdownSeconds);
  };

  const changeSpeed = (delta: number) =>
    set({ speed: Math.min(SPEED_MAX, Math.max(SPEED_MIN, speed + delta)) });

  const applyText = (shouldSaveToCaption: boolean) => {
    setScriptText(draftText);
    if (shouldSaveToCaption) onSaveText?.(draftText);
    setRestartKey((key) => key + 1);
    setPanel("none");
  };

  const handleUseTake = async () => {
    const take = recorder.take;
    if (!take) return;
    setIsUploading(true);
    try {
      const extension = take.isMp4 ? "mp4" : "webm";
      const file = new File(
        [take.blob],
        `gravacao-${new Date().toISOString().replace(/[:.]/g, "-")}.${extension}`,
        { type: `video/${extension}` },
      );
      await onUseVideo(file, take.durationSeconds);
      recorder.clearTake();
      onClose();
    } catch {
      // O toast do erro vem do onUseVideo; a tomada fica para tentar de novo (CB-10).
    } finally {
      setIsUploading(false);
    }
  };

  const isMirroredPreview = camera === "user";
  const isBusy = recorder.isRecording || countdown !== null;

  if (recorder.take) {
    return (
      <div className="relative flex size-full flex-col bg-black text-white">
        <video
          src={`${recorder.take.url}#t=0.1`}
          controls
          playsInline
          className="min-h-0 flex-1 object-contain"
        />
        <div className="flex flex-col gap-3 p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <p className="text-center text-xs text-white/70">
            {recorder.take.width > 0 &&
              `${recorder.take.width}×${recorder.take.height} · `}
            {recorder.take.isMp4
              ? "MP4, pronto para o Instagram"
              : "WebM: o Claude converte para MP4 pelo MCP do ÓRBITA antes de publicar"}
          </p>
          <div className="flex gap-3">
            <button
              type="button"
              onClick={recorder.clearTake}
              disabled={isUploading}
              className="flex flex-1 items-center justify-center gap-2 rounded-full border border-white/30 py-3 font-semibold disabled:opacity-40"
            >
              <RotateCcwIcon className="size-4" /> Gravar de novo
            </button>
            <button
              type="button"
              onClick={handleUseTake}
              disabled={isUploading}
              className="flex flex-1 items-center justify-center gap-2 rounded-full bg-white py-3 font-semibold text-black disabled:opacity-60"
            >
              {isUploading ? (
                <OrbitaSpinner className="size-4" />
              ) : (
                <CheckIcon className="size-4" />
              )}
              {isUploading ? "Enviando..." : "Usar este vídeo"}
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="relative size-full overflow-hidden bg-black text-white">
      {/* No computador, a moldura 9:16 mostra exatamente o recorte que vai para o arquivo. */}
      <div className="absolute inset-0 overflow-hidden sm:right-auto sm:left-1/2 sm:aspect-[9/16] sm:-translate-x-1/2">
        <video
          ref={recorder.videoRef}
          muted
          playsInline
          autoPlay
          className="size-full object-cover"
          style={{ transform: isMirroredPreview ? "scaleX(-1)" : undefined }}
        />
      </div>

      {recorder.status === "starting" && (
        <div className="absolute inset-0 flex items-center justify-center">
          <OrbitaSpinner className="size-8" />
        </div>
      )}
      {(recorder.status === "denied" || recorder.status === "unavailable") && (
        <div className="absolute inset-0 flex items-center justify-center p-8 text-center">
          <p className="max-w-sm text-sm text-white/80">
            {recorder.status === "denied"
              ? "O navegador não liberou a câmera ou o microfone. Libere nas permissões do site (ícone ao lado do endereço) e abra o gravador de novo."
              : 'Não achamos câmera neste aparelho ou o navegador não grava vídeo. Use o "Adicionar vídeo".'}
          </p>
        </div>
      )}

      {recorder.status === "ready" && (
        <TeleprompterText
          text={scriptText}
          isPlaying={isScrolling}
          restartKey={restartKey}
          canAdjustBox={!isBusy && panel === "none"}
        />
      )}

      <div className="absolute inset-x-0 top-0 flex items-center justify-between p-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
        <button
          type="button"
          onClick={onClose}
          disabled={isBusy}
          aria-label="Fechar o gravador"
          className="flex size-10 items-center justify-center rounded-full bg-black/50 disabled:opacity-30"
        >
          <XIcon className="size-5" />
        </button>
        {recorder.isRecording && (
          <div className="flex items-center gap-2 rounded-full bg-black/50 px-3 py-1.5 text-sm font-semibold tabular-nums">
            <span className="size-2 animate-pulse rounded-full bg-destructive" />
            {formatElapsed(recorder.elapsedSeconds)}
          </div>
        )}
        {!isBusy && (
          <button
            type="button"
            onClick={() => {
              setDraftText(scriptText);
              setPanel(panel === "edit" ? "none" : "edit");
            }}
            aria-label="Ajustar o texto"
            className="flex size-10 items-center justify-center rounded-full bg-black/50"
          >
            <PencilIcon className="size-5" />
          </button>
        )}
      </div>

      {countdown !== null && countdown > 0 && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-[9rem] font-bold drop-shadow-lg">
          {countdown}
        </div>
      )}

      {panel === "edit" && (
        <div className="absolute inset-x-0 top-16 bottom-0 flex flex-col gap-3 bg-black/85 p-4">
          <p className="text-sm font-semibold">Texto do teleprompter</p>
          <Textarea
            value={draftText}
            onChange={(event) => setDraftText(event.target.value)}
            placeholder="Escreva o texto aqui"
            className="min-h-0 flex-1 resize-none border-white/20 bg-white/10 text-base text-white"
            autoFocus
          />
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => applyText(false)}
              className="flex-1 rounded-full border border-white/30 py-2.5 text-sm font-semibold"
            >
              Usar só nesta gravação
            </button>
            {onSaveText && (
              <button
                type="button"
                onClick={() => applyText(true)}
                className="flex-1 rounded-full bg-white py-2.5 text-sm font-semibold text-black"
              >
                Salvar na legenda
              </button>
            )}
          </div>
        </div>
      )}

      <div className="absolute inset-x-0 bottom-0 flex flex-col">
        {panel === "settings" && <TeleprompterSettingsPanel />}
        <div className="bg-black/70 px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <div className="mx-auto flex max-w-md items-center justify-between gap-2">
            <div className="flex w-28 items-center gap-2">
              {recorder.isRecording ? (
                <>
                  <button
                    type="button"
                    onClick={recorder.discardRecording}
                    aria-label="Descartar a tomada"
                    className="flex size-10 items-center justify-center"
                  >
                    <Trash2Icon className="size-5" />
                  </button>
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/30">
                    <div
                      ref={recorder.micLevelRef}
                      className="h-full w-0 rounded-full bg-success"
                    />
                  </div>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      setPanel(panel === "settings" ? "none" : "settings")
                    }
                    disabled={countdown !== null}
                    aria-label="Configurações do teleprompter"
                    className="flex flex-col items-center gap-0.5 text-[11px]"
                  >
                    {panel === "settings" ? (
                      <ChevronDownIcon className="size-6" />
                    ) : (
                      <SettingsIcon className="size-6" />
                    )}
                    Ajustes
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      set({
                        camera: camera === "user" ? "environment" : "user",
                      })
                    }
                    disabled={countdown !== null}
                    aria-label="Trocar a câmera"
                    className="flex flex-col items-center gap-0.5 text-[11px]"
                  >
                    <SwitchCameraIcon className="size-6" />
                    Câmera
                  </button>
                </>
              )}
            </div>

            <button
              type="button"
              onClick={handleRecordPress}
              disabled={recorder.status !== "ready" || countdown !== null}
              aria-label={
                recorder.isRecording ? "Parar de gravar" : "Começar a gravar"
              }
              className="flex size-[72px] shrink-0 items-center justify-center rounded-full border-4 border-white disabled:opacity-40"
            >
              <span
                className={cn(
                  "bg-destructive transition-all",
                  recorder.isRecording
                    ? "size-7 rounded-md"
                    : "size-14 rounded-full",
                )}
              />
            </button>

            <div className="flex w-28 flex-col items-center gap-1">
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => changeSpeed(-1)}
                  aria-label="Diminuir a velocidade"
                  className="flex size-8 items-center justify-center"
                >
                  <MinusIcon className="size-5" />
                </button>
                <button
                  type="button"
                  onClick={() => setIsScrolling((scrolling) => !scrolling)}
                  aria-label={isScrolling ? "Pausar o texto" : "Rolar o texto"}
                  className="flex size-8 items-center justify-center"
                >
                  {isScrolling ? (
                    <PauseIcon className="size-5" />
                  ) : (
                    <PlayIcon className="size-5" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => changeSpeed(1)}
                  aria-label="Aumentar a velocidade"
                  className="flex size-8 items-center justify-center"
                >
                  <PlusIcon className="size-5" />
                </button>
              </div>
              <span className="text-[11px] tabular-nums">
                Velocidade {speed}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function formatElapsed(totalSeconds: number) {
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}
