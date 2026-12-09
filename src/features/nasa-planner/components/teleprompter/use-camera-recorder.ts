"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { TeleprompterCamera } from "./use-teleprompter-settings";

// Câmera + gravação do teleprompter (spec 0177). Câmera e microfone só ficam
// ligados enquanto o gravador está aberto (seção 7 da spec).

const MP4_MIME_CANDIDATES = [
  "video/mp4;codecs=avc1.42E01E,mp4a.40.2",
  "video/mp4;codecs=avc1,mp4a",
  "video/mp4",
];
const WEBM_MIME_CANDIDATES = [
  "video/webm;codecs=vp9,opus",
  "video/webm;codecs=vp8,opus",
  "video/webm",
];

export interface RecordedTake {
  blob: Blob;
  url: string;
  mimeType: string;
  isMp4: boolean;
  durationSeconds: number;
  /** Resolução real do arquivo gravado (já recortado em 9:16 quando a câmera filma deitado). */
  width: number;
  height: number;
}

/** MP4 primeiro: o Instagram não aceita WebM em Reels (spec 0177, RNF-1). */
export function pickRecordingMimeType(): string | null {
  if (typeof MediaRecorder === "undefined") return null;
  return (
    [...MP4_MIME_CANDIDATES, ...WEBM_MIME_CANDIDATES].find((mimeType) =>
      MediaRecorder.isTypeSupported(mimeType),
    ) ?? ""
  );
}

const REEL_ASPECT_RATIO = 9 / 16;
const ASPECT_TOLERANCE = 0.02;
const MAX_OUTPUT_HEIGHT = 1920;

interface CropPlan {
  sourceX: number;
  sourceY: number;
  sourceWidth: number;
  sourceHeight: number;
  outputWidth: number;
  outputHeight: number;
}

/** Recorte central em 9:16; null quando a câmera já entrega em pé (celular). */
export function planReelCrop(
  frameWidth: number,
  frameHeight: number,
): CropPlan | null {
  if (frameWidth <= 0 || frameHeight <= 0) return null;
  const frameRatio = frameWidth / frameHeight;
  if (Math.abs(frameRatio - REEL_ASPECT_RATIO) <= ASPECT_TOLERANCE) return null;
  const sourceHeight =
    frameRatio > REEL_ASPECT_RATIO
      ? frameHeight
      : Math.round(frameWidth / REEL_ASPECT_RATIO);
  const sourceWidth =
    frameRatio > REEL_ASPECT_RATIO
      ? Math.round(frameHeight * REEL_ASPECT_RATIO)
      : frameWidth;
  const outputHeight = Math.min(sourceHeight, MAX_OUTPUT_HEIGHT) & ~1;
  const outputWidth = Math.round(outputHeight * REEL_ASPECT_RATIO) & ~1;
  return {
    sourceX: Math.round((frameWidth - sourceWidth) / 2),
    sourceY: Math.round((frameHeight - sourceHeight) / 2),
    sourceWidth,
    sourceHeight,
    outputWidth,
    outputHeight,
  };
}

export function canRecordInThisBrowser(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof MediaRecorder !== "undefined" &&
    Boolean(navigator.mediaDevices?.getUserMedia)
  );
}

type CameraStatus = "idle" | "starting" | "ready" | "denied" | "unavailable";

export function useCameraRecorder(camera: TeleprompterCamera) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const micLevelRef = useRef<HTMLDivElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const startedAtRef = useRef(0);
  const shouldDiscardRef = useRef(false);
  const audioContextRef = useRef<AudioContext | null>(null);
  const meterFrameRef = useRef<number | null>(null);
  const cropFrameRef = useRef<number | null>(null);

  const [status, setStatus] = useState<CameraStatus>("idle");
  const [isRecording, setIsRecording] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [take, setTake] = useState<RecordedTake | null>(null);

  const stopMicMeter = useCallback(() => {
    if (meterFrameRef.current !== null)
      cancelAnimationFrame(meterFrameRef.current);
    meterFrameRef.current = null;
    void audioContextRef.current?.close().catch(() => undefined);
    audioContextRef.current = null;
  }, []);

  const stopStream = useCallback(() => {
    stopMicMeter();
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
  }, [stopMicMeter]);

  // O nível do microfone mexe direto no DOM: nada de re-render a cada quadro.
  const startMicMeter = useCallback((stream: MediaStream) => {
    if (stream.getAudioTracks().length === 0) return;
    const audioContext = new AudioContext();
    const analyser = audioContext.createAnalyser();
    analyser.fftSize = 512;
    audioContext.createMediaStreamSource(stream).connect(analyser);
    audioContextRef.current = audioContext;
    const samples = new Uint8Array(analyser.fftSize);
    const tick = () => {
      analyser.getByteTimeDomainData(samples);
      let peak = 0;
      for (const sample of samples)
        peak = Math.max(peak, Math.abs(sample - 128));
      if (micLevelRef.current)
        micLevelRef.current.style.width = `${Math.min(100, Math.round((peak / 128) * 160))}%`;
      meterFrameRef.current = requestAnimationFrame(tick);
    };
    tick();
  }, []);

  const startStream = useCallback(async () => {
    if (!canRecordInThisBrowser()) {
      setStatus("unavailable");
      return;
    }
    stopStream();
    setStatus("starting");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: camera,
          width: { ideal: 1080 },
          height: { ideal: 1920 },
          frameRate: { ideal: 30, max: 30 },
          aspectRatio: { ideal: 9 / 16 },
        },
        audio: { echoCancellation: true, noiseSuppression: true },
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => undefined);
      }
      startMicMeter(stream);
      setStatus("ready");
    } catch (error) {
      const isDenied =
        error instanceof DOMException &&
        (error.name === "NotAllowedError" || error.name === "SecurityError");
      setStatus(isDenied ? "denied" : "unavailable");
    }
  }, [camera, startMicMeter, stopStream]);

  const stopCropLoop = useCallback(() => {
    if (cropFrameRef.current !== null)
      cancelAnimationFrame(cropFrameRef.current);
    cropFrameRef.current = null;
  }, []);

  // Webcam de computador filma deitado: grava o recorte 9:16 que a pessoa vê na tela.
  const buildRecordingStream = useCallback((cameraStream: MediaStream) => {
    const videoElement = videoRef.current;
    const frameWidth = videoElement?.videoWidth ?? 0;
    const frameHeight = videoElement?.videoHeight ?? 0;
    const crop = videoElement ? planReelCrop(frameWidth, frameHeight) : null;
    const canvas = document.createElement("canvas");
    const context = crop ? canvas.getContext("2d") : null;
    if (
      !videoElement ||
      !crop ||
      !context ||
      typeof canvas.captureStream !== "function"
    ) {
      return { stream: cameraStream, width: frameWidth, height: frameHeight };
    }
    canvas.width = crop.outputWidth;
    canvas.height = crop.outputHeight;
    const drawFrame = () => {
      context.drawImage(
        videoElement,
        crop.sourceX,
        crop.sourceY,
        crop.sourceWidth,
        crop.sourceHeight,
        0,
        0,
        crop.outputWidth,
        crop.outputHeight,
      );
      cropFrameRef.current = requestAnimationFrame(drawFrame);
    };
    drawFrame();
    const croppedStream = canvas.captureStream(30);
    cameraStream
      .getAudioTracks()
      .forEach((audioTrack) => croppedStream.addTrack(audioTrack));
    return {
      stream: croppedStream,
      width: crop.outputWidth,
      height: crop.outputHeight,
    };
  }, []);

  const startRecording = useCallback(() => {
    const cameraStream = streamRef.current;
    if (!cameraStream) return;
    const mimeType = pickRecordingMimeType();
    if (mimeType === null) return;
    const recording = buildRecordingStream(cameraStream);
    const recorder = new MediaRecorder(recording.stream, {
      ...(mimeType ? { mimeType } : {}),
      // Bitrate alto: a tomada é o original que a IA vai editar e converter (spec 0177, RNF-2).
      videoBitsPerSecond: 10_000_000,
      audioBitsPerSecond: 192_000,
    });
    chunksRef.current = [];
    shouldDiscardRef.current = false;
    recorder.ondataavailable = (event) => {
      if (event.data.size > 0) chunksRef.current.push(event.data);
    };
    recorder.onstop = () => {
      stopCropLoop();
      setIsRecording(false);
      if (shouldDiscardRef.current || chunksRef.current.length === 0) return;
      const finalMimeType = recorder.mimeType || mimeType || "video/webm";
      const blob = new Blob(chunksRef.current, {
        type: finalMimeType.split(";")[0],
      });
      setTake({
        width: recording.width,
        height: recording.height,
        blob,
        url: URL.createObjectURL(blob),
        mimeType: finalMimeType,
        isMp4: finalMimeType.includes("mp4"),
        durationSeconds: Math.max(
          1,
          Math.round((Date.now() - startedAtRef.current) / 1000),
        ),
      });
    };
    recorder.start(1000);
    recorderRef.current = recorder;
    startedAtRef.current = Date.now();
    setElapsedSeconds(0);
    setIsRecording(true);
  }, [buildRecordingStream, stopCropLoop]);

  const stopRecording = useCallback(() => {
    if (recorderRef.current?.state === "recording") recorderRef.current.stop();
  }, []);

  const discardRecording = useCallback(() => {
    shouldDiscardRef.current = true;
    stopRecording();
  }, [stopRecording]);

  const clearTake = useCallback(() => {
    setTake((currentTake) => {
      if (currentTake) URL.revokeObjectURL(currentTake.url);
      return null;
    });
  }, []);

  useEffect(() => {
    if (!isRecording) return;
    const interval = setInterval(
      () =>
        setElapsedSeconds(
          Math.floor((Date.now() - startedAtRef.current) / 1000),
        ),
      250,
    );
    return () => clearInterval(interval);
  }, [isRecording]);

  // Celular bloqueou ou a aba saiu da frente: para e guarda a tomada parcial (CB-5).
  useEffect(() => {
    const handleVisibility = () => {
      if (document.visibilityState === "hidden") stopRecording();
    };
    document.addEventListener("visibilitychange", handleVisibility);
    return () =>
      document.removeEventListener("visibilitychange", handleVisibility);
  }, [stopRecording]);

  useEffect(
    () => () => {
      shouldDiscardRef.current = true;
      if (recorderRef.current?.state === "recording")
        recorderRef.current.stop();
      stopCropLoop();
      stopStream();
    },
    [stopCropLoop, stopStream],
  );

  return {
    videoRef,
    micLevelRef,
    status,
    isRecording,
    elapsedSeconds,
    take,
    startStream,
    stopStream,
    startRecording,
    stopRecording,
    discardRecording,
    clearTake,
  };
}
