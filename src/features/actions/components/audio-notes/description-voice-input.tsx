"use client";

import { useEffect, useRef, useState } from "react";
import {
  CheckIcon,
  FileAudioIcon,
  MicIcon,
  PauseIcon,
  PlayIcon,
  Trash2Icon,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { uploadFileToStorage } from "@/lib/upload-to-storage";
import { GUIDE_ANCHORS } from "@/features/astro-guides/lib/anchors";
import { useTranscribeActionAudio } from "../../hooks/use-action-audio-transcription";
import {
  MAX_RECORDING_SECONDS,
  useMeetingRecorder,
  type MeetingRecordingResult,
} from "../../hooks/use-meeting-recorder";
import {
  audioFileExtension,
  formatClock,
  isLongAudio,
  type ActionAttachment,
} from "../../lib/audio-attachments";
import {
  buildRecordingBlob,
  deleteRecording,
  listPendingRecordings,
  type MeetingRecordingMeta,
} from "../../lib/meeting-recording-store";
import { PendingRecordingsNotice } from "./pending-recordings-notice";

// Microfone da descrição: grava (até 2h) ou recebe um arquivo. Áudio curto vira
// texto na descrição; áudio longo só vai para os anexos (spec 0194).

const LONG_AUDIO_NOTICE =
  "Áudio longo salvo nos anexos. Baixe e envie para o ChatGPT ou o Claude para transcrever.";

interface Props {
  /** Chave da gravação no aparelho: `action:<id>` ou `new-action:<workspaceId>`. */
  scopeKey: string;
  onTranscribed: (text: string) => void;
  onAudioAttached: (audio: ActionAttachment) => void;
  onProcessingChange?: (isProcessing: boolean) => void;
  disabled?: boolean;
}

interface AudioToProcess {
  file: File;
  durationSeconds?: number;
  recordedAt: number;
  recordingId?: string;
}

function readAudioDurationSeconds(file: File): Promise<number | undefined> {
  return new Promise((resolve) => {
    const audio = document.createElement("audio");
    const objectUrl = URL.createObjectURL(file);
    const finish = (duration?: number) => {
      URL.revokeObjectURL(objectUrl);
      resolve(
        duration !== undefined && Number.isFinite(duration)
          ? duration
          : undefined,
      );
    };
    audio.preload = "metadata";
    audio.onloadedmetadata = () => finish(audio.duration);
    audio.onerror = () => finish(undefined);
    audio.src = objectUrl;
  });
}

export function DescriptionVoiceInput({
  scopeKey,
  onTranscribed,
  onAudioAttached,
  onProcessingChange,
  disabled,
}: Props) {
  const [isUploading, setIsUploading] = useState(false);
  const [pendingRecordings, setPendingRecordings] = useState<
    MeetingRecordingMeta[]
  >([]);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const transcribeAudio = useTranscribeActionAudio();

  const isProcessing = isUploading || transcribeAudio.isPending;
  useEffect(() => {
    onProcessingChange?.(isProcessing);
  }, [isProcessing, onProcessingChange]);

  const refreshPendingRecordings = () => {
    void listPendingRecordings(scopeKey)
      .then(setPendingRecordings)
      .catch(() => setPendingRecordings([]));
  };
  useEffect(refreshPendingRecordings, [scopeKey]);

  const processAudio = async ({
    file,
    durationSeconds,
    recordedAt,
    recordingId,
  }: AudioToProcess) => {
    const isLong = isLongAudio({ durationSeconds, size: file.size });
    if (isLong) {
      toast.info(LONG_AUDIO_NOTICE);
    } else {
      transcribeAudio.mutate(
        { audio: file, fileName: file.name },
        {
          onSuccess: ({ text }) => {
            if (text) onTranscribed(text);
            else toast.info("Não encontrei fala nesse áudio para transcrever.");
          },
          onError: (error) =>
            toast.error(
              error.message ||
                "Não foi possível transcrever o áudio. Ele ficou salvo nos anexos.",
            ),
        },
      );
    }

    setIsUploading(true);
    try {
      const key = await uploadFileToStorage(file, { isImage: false });
      onAudioAttached({
        name: file.name,
        url: key,
        type: file.type || undefined,
        size: file.size,
        durationSeconds:
          durationSeconds !== undefined
            ? Math.round(durationSeconds)
            : undefined,
        recordedAt,
      });
      if (recordingId) await deleteRecording(recordingId);
    } catch (error) {
      toast.error(
        recordingId
          ? "Não deu para salvar a gravação agora. Ela ficou guardada neste aparelho: tente de novo pelo aviso."
          : error instanceof Error
            ? error.message
            : "Falha ao salvar o áudio nos anexos",
      );
    } finally {
      setIsUploading(false);
      refreshPendingRecordings();
    }
  };

  const saveRecording = (result: MeetingRecordingResult) => {
    const fileName = `reuniao-${result.recordedAt}.${audioFileExtension(result.mimeType)}`;
    void processAudio({
      file: new File([result.blob], fileName, { type: result.mimeType }),
      durationSeconds: result.durationSeconds,
      recordedAt: result.recordedAt,
      recordingId: result.recordingId,
    });
  };

  const recorder = useMeetingRecorder({
    scopeKey,
    onAutoStopped: (result) => {
      toast.info("A gravação chegou a 2 horas e foi encerrada.");
      saveRecording(result);
    },
  });

  const handleFinish = async () => {
    const result = await recorder.stop();
    if (result) saveRecording(result);
  };

  const handleDiscard = async () => {
    const result = await recorder.stop();
    if (result) await deleteRecording(result.recordingId);
    refreshPendingRecordings();
  };

  const handleRecoverRecording = async (meta: MeetingRecordingMeta) => {
    const blob = await buildRecordingBlob(meta);
    if (!blob) {
      toast.error("Não encontrei essa gravação no aparelho.");
      await deleteRecording(meta.recordingId);
      refreshPendingRecordings();
      return;
    }
    saveRecording({
      recordingId: meta.recordingId,
      blob,
      mimeType: meta.mimeType,
      durationSeconds: meta.durationSeconds,
      recordedAt: meta.startedAt,
    });
  };

  const handleDiscardPending = async (meta: MeetingRecordingMeta) => {
    await deleteRecording(meta.recordingId);
    refreshPendingRecordings();
  };

  const handleFileChosen = async (
    event: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (!file.type.startsWith("audio/")) {
      toast.error("Escolha um arquivo de áudio");
      return;
    }
    const durationSeconds = await readAudioDurationSeconds(file);
    void processAudio({
      file,
      durationSeconds,
      recordedAt: file.lastModified || Date.now(),
    });
  };

  if (recorder.status !== "idle") {
    const isPaused = recorder.status === "paused";
    return (
      <div className="flex basis-full items-center gap-2 rounded-full bg-secondary/60 px-3 py-1.5">
        <span
          className={`size-2 shrink-0 rounded-full bg-destructive ${isPaused ? "" : "animate-pulse"}`}
        />
        <span className="text-sm font-medium tabular-nums">
          {formatClock(recorder.elapsedSeconds)}
          <span className="text-muted-foreground">
            {" "}
            / {formatClock(MAX_RECORDING_SECONDS)}
          </span>
        </span>
        <div className="flex-1" />
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="size-8"
          onClick={handleDiscard}
          title="Descartar gravação"
        >
          <Trash2Icon className="size-4 text-muted-foreground" />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="size-8"
          onClick={isPaused ? recorder.resume : recorder.pause}
          title={isPaused ? "Continuar" : "Pausar"}
        >
          {isPaused ? (
            <PlayIcon className="size-4" />
          ) : (
            <PauseIcon className="size-4" />
          )}
        </Button>
        <Button
          type="button"
          size="icon"
          className="size-8 rounded-full"
          onClick={handleFinish}
          title="Terminar e salvar"
        >
          <CheckIcon className="size-4" />
        </Button>
      </div>
    );
  }

  const isBusy = disabled || isProcessing;

  return (
    <>
      <div className="flex items-center gap-1">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="size-8"
          onClick={() => void recorder.start()}
          disabled={isBusy}
          title="Gravar áudio (até 2h)"
          aria-label="Gravar áudio"
          data-guide={GUIDE_ANCHORS.actionAudioRecord.id}
        >
          <MicIcon className="size-4" />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="size-8"
          onClick={() => fileInputRef.current?.click()}
          disabled={isBusy}
          title="Enviar arquivo de áudio"
          aria-label="Enviar arquivo de áudio"
        >
          <FileAudioIcon className="size-4" />
        </Button>
        {isProcessing && (
          <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <Spinner className="size-3.5" />
            {transcribeAudio.isPending
              ? "Transcrevendo..."
              : "Salvando áudio..."}
          </span>
        )}
        <input
          ref={fileInputRef}
          type="file"
          accept="audio/*"
          className="hidden"
          onChange={handleFileChosen}
        />
      </div>
      <PendingRecordingsNotice
        recordings={pendingRecordings}
        onSave={handleRecoverRecording}
        onDiscard={handleDiscardPending}
        disabled={isBusy}
      />
    </>
  );
}
