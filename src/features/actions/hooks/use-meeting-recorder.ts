"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import {
  holdRecording,
  releaseRecording,
  saveRecordingChunk,
  type MeetingRecordingMeta,
} from "../lib/meeting-recording-store";

// Gravador de reunião (spec 0194): pedaços a cada 10 s guardados no aparelho,
// tela ligada enquanto grava e parada automática em 2h.

export const MAX_RECORDING_SECONDS = 2 * 60 * 60;
const CHUNK_INTERVAL_MS = 10_000;
const VOICE_BITS_PER_SECOND = 24_000;
const RECORDING_MIME_CANDIDATES = [
  "audio/webm;codecs=opus",
  "audio/webm",
  "audio/mp4",
  "audio/ogg;codecs=opus",
];

export type MeetingRecorderStatus = "idle" | "starting" | "recording" | "paused";
/** Parada sem a pessoa pedir: chegou ao limite ou o aparelho cortou o microfone. */
export type RecordingEndReason = "limit" | "interrupted";

export interface MeetingRecordingResult {
  recordingId: string;
  blob: Blob;
  mimeType: string;
  durationSeconds: number;
  recordedAt: number;
}

type WakeLockHandle = { release: () => Promise<void> };
type WakeLockNavigator = Navigator & {
  wakeLock?: { request: (type: "screen") => Promise<WakeLockHandle> };
};

function pickRecordingMimeType(): string | undefined {
  if (typeof MediaRecorder.isTypeSupported !== "function") return undefined;
  return RECORDING_MIME_CANDIDATES.find((mimeType) =>
    MediaRecorder.isTypeSupported(mimeType),
  );
}

export const isMeetingRecordingSupported = () =>
  typeof window !== "undefined" &&
  !!navigator.mediaDevices?.getUserMedia &&
  typeof window.MediaRecorder === "function";

export function useMeetingRecorder({
  scopeKey,
  userId,
  onAutoStopped,
}: {
  scopeKey: string;
  userId: string | undefined;
  onAutoStopped: (
    result: MeetingRecordingResult,
    reason: RecordingEndReason,
  ) => void;
}) {
  const [status, setStatus] = useState<MeetingRecorderStatus>("idle");
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const metaRef = useRef<MeetingRecordingMeta | null>(null);
  const saveChainRef = useRef<Promise<void>>(Promise.resolve());
  const hasWarnedStorageRef = useRef(false);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  // Tempo pelo relógio: em aba escondida o navegador atrasa o setInterval.
  const finishedSegmentsMsRef = useRef(0);
  const segmentStartedAtRef = useRef<number | null>(null);
  const isStartingRef = useRef(false);
  const isMountedRef = useRef(true);
  const wakeLockRef = useRef<WakeLockHandle | null>(null);
  const stopResolverRef = useRef<
    ((result: MeetingRecordingResult | null) => void) | null
  >(null);
  const onAutoStoppedRef = useRef(onAutoStopped);
  useEffect(() => {
    onAutoStoppedRef.current = onAutoStopped;
  }, [onAutoStopped]);

  const requestWakeLock = useCallback(async () => {
    const wakeLock = (navigator as WakeLockNavigator).wakeLock;
    if (!wakeLock) return false;
    try {
      const handle = await wakeLock.request("screen");
      // A gravação pode ter terminado enquanto o navegador respondia.
      if (!recorderRef.current || recorderRef.current.state === "inactive") {
        void handle.release().catch(() => undefined);
        return true;
      }
      wakeLockRef.current = handle;
      return true;
    } catch {
      return false;
    }
  }, []);

  const releaseWakeLock = useCallback(() => {
    void wakeLockRef.current?.release().catch(() => undefined);
    wakeLockRef.current = null;
  }, []);

  // O navegador solta a tela ligada quando a aba sai de foco; pede de novo na volta.
  useEffect(() => {
    if (status === "idle" || status === "starting") return;
    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") void requestWakeLock();
    };
    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () =>
      document.removeEventListener("visibilitychange", handleVisibilityChange);
  }, [status, requestWakeLock]);

  const readElapsedSeconds = () => {
    const currentSegmentMs = segmentStartedAtRef.current
      ? Date.now() - segmentStartedAtRef.current
      : 0;
    return Math.min(
      MAX_RECORDING_SECONDS,
      Math.floor((finishedSegmentsMsRef.current + currentSegmentMs) / 1000),
    );
  };

  const stopTimer = () => {
    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = null;
    if (segmentStartedAtRef.current) {
      finishedSegmentsMsRef.current += Date.now() - segmentStartedAtRef.current;
      segmentStartedAtRef.current = null;
    }
  };

  const finishRecording = useCallback(() => {
    const recorder = recorderRef.current;
    if (!recorder || recorder.state === "inactive")
      return Promise.resolve<MeetingRecordingResult | null>(null);
    stopTimer();
    return new Promise<MeetingRecordingResult | null>((resolve) => {
      stopResolverRef.current = resolve;
      recorder.stop();
    });
  }, []);

  const startTimer = () => {
    stopTimer();
    segmentStartedAtRef.current = Date.now();
    timerRef.current = setInterval(() => {
      const elapsed = readElapsedSeconds();
      setElapsedSeconds(elapsed);
      if (elapsed >= MAX_RECORDING_SECONDS) {
        void finishRecording().then((result) => {
          if (result) onAutoStoppedRef.current(result, "limit");
        });
      }
    }, 1000);
  };

  const start = async () => {
    if (!userId || isStartingRef.current) return;
    if (recorderRef.current && recorderRef.current.state !== "inactive") return;
    if (!isMeetingRecordingSupported()) {
      toast.error("Seu navegador não grava áudio.");
      return;
    }
    // Trava antes de pedir o microfone: clique duplo abriria dois gravadores.
    isStartingRef.current = true;
    setStatus("starting");
    try {
      await openMicrophone(userId);
    } finally {
      isStartingRef.current = false;
      if (!recorderRef.current || recorderRef.current.state === "inactive")
        setStatus("idle");
    }
  };

  const openMicrophone = async (recordingUserId: string) => {
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
    } catch {
      toast.error("Erro ao acessar o microfone.");
      return;
    }

    // A tela fechou enquanto o navegador pedia permissão.
    if (!isMountedRef.current) {
      stream.getTracks().forEach((track) => track.stop());
      return;
    }

    const preferredMimeType = pickRecordingMimeType();
    let recorder: MediaRecorder;
    try {
      recorder = new MediaRecorder(stream, {
        ...(preferredMimeType ? { mimeType: preferredMimeType } : {}),
        audioBitsPerSecond: VOICE_BITS_PER_SECOND,
      });
    } catch {
      stream.getTracks().forEach((track) => track.stop());
      toast.error("Seu navegador não conseguiu iniciar a gravação.");
      return;
    }
    const mimeType = (
      recorder.mimeType ||
      preferredMimeType ||
      "audio/webm"
    ).split(";")[0];
    const startedAt = Date.now();
    const meta: MeetingRecordingMeta = {
      recordingId: `${scopeKey}:${startedAt}`,
      scopeKey,
      userId: recordingUserId,
      mimeType,
      startedAt,
      updatedAt: startedAt,
      durationSeconds: 0,
      chunkCount: 0,
    };

    streamRef.current = stream;
    recorderRef.current = recorder;
    metaRef.current = meta;
    chunksRef.current = [];
    saveChainRef.current = Promise.resolve();
    hasWarnedStorageRef.current = false;
    finishedSegmentsMsRef.current = 0;
    segmentStartedAtRef.current = null;
    void holdRecording(meta.recordingId);
    setElapsedSeconds(0);

    recorder.ondataavailable = (event) => {
      if (event.data.size === 0 || !metaRef.current) return;
      const index = chunksRef.current.length;
      chunksRef.current.push(event.data);
      const snapshot: MeetingRecordingMeta = {
        ...metaRef.current,
        updatedAt: Date.now(),
        durationSeconds: readElapsedSeconds(),
        chunkCount: index + 1,
      };
      metaRef.current = snapshot;
      saveChainRef.current = saveChainRef.current
        .then(() => saveRecordingChunk(snapshot, index, event.data))
        .catch(() => {
          if (hasWarnedStorageRef.current) return;
          hasWarnedStorageRef.current = true;
          toast.warning(
            "Sem espaço no aparelho para a cópia de segurança. A gravação continua, mas não feche a página.",
          );
        });
    };

    recorder.onstop = () => {
      stopTimer();
      const durationSeconds = readElapsedSeconds();
      streamRef.current?.getTracks().forEach((track) => track.stop());
      releaseWakeLock();
      setStatus("idle");
      const resolve = stopResolverRef.current;
      stopResolverRef.current = null;
      const finalMeta = metaRef.current;
      void saveChainRef.current.then(() => {
        if (!finalMeta || chunksRef.current.length === 0) {
          if (finalMeta) void releaseRecording(finalMeta.recordingId);
          return resolve?.(null);
        }
        // Tela fechada no meio: a gravação fica no aparelho, para salvar na volta.
        if (!isMountedRef.current && !resolve) {
          void releaseRecording(finalMeta.recordingId);
          return;
        }
        const deliver =
          resolve ??
          ((result: MeetingRecordingResult) =>
            onAutoStoppedRef.current(result, "interrupted"));
        deliver({
          recordingId: finalMeta.recordingId,
          blob: new Blob(chunksRef.current, { type: mimeType }),
          mimeType,
          durationSeconds,
          recordedAt: finalMeta.startedAt,
        });
      });
    };

    recorder.start(CHUNK_INTERVAL_MS);
    setStatus("recording");
    startTimer();
    const hasWakeLock = await requestWakeLock();
    if (!hasWakeLock)
      toast.info("Deixe a tela ligada até terminar a gravação.");
  };

  const pause = () => {
    if (recorderRef.current?.state !== "recording") return;
    recorderRef.current.pause();
    stopTimer();
    setStatus("paused");
  };

  const resume = () => {
    if (recorderRef.current?.state !== "paused") return;
    recorderRef.current.resume();
    startTimer();
    setStatus("recording");
  };

  // Fechar a tela no meio para o microfone; os pedaços já guardados ficam para recuperar.
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      stopTimer();
      const recorder = recorderRef.current;
      if (recorder && recorder.state !== "inactive") recorder.stop();
      streamRef.current?.getTracks().forEach((track) => track.stop());
      void wakeLockRef.current?.release().catch(() => undefined);
    };
  }, []);

  return {
    status,
    elapsedSeconds,
    start,
    pause,
    resume,
    stop: finishRecording,
  };
}
