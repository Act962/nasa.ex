"use client";

import { useEffect, useRef, useState } from "react";
import { mediaUrl } from "../../lib/media-url";
import type { GameRendererProps, PlayResult } from "../../lib/play-types";

// Raspadinha (spec 0204). O prêmio é sorteado no primeiro toque; raspar só revela.

const REVEAL_PERCENT = 55;
const BRUSH_RADIUS = 36;
/** Conferir quanto foi raspado custa caro (lê os pixels): uma vez a cada tantos movimentos. */
const CHECK_EVERY_MOVES = 6;

export function ScratchGame({ settings, onPlay, onFinished, isDisabled }: GameRendererProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [result, setResult] = useState<PlayResult | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const isDrawingRef = useRef(false);
  const isFinishedRef = useRef(false);
  const lastPointRef = useRef<{ x: number; y: number } | null>(null);
  const movesSinceCheckRef = useRef(0);

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;
    context.globalCompositeOperation = "source-over";
    // Camada "prateada": a cor da superfície com brilho diagonal e pontinhos, como uma raspadinha de papel.
    const shine = context.createLinearGradient(0, 0, canvas.width, canvas.height);
    shine.addColorStop(0, "rgba(255,255,255,0.45)");
    shine.addColorStop(0.5, "rgba(255,255,255,0)");
    shine.addColorStop(1, "rgba(0,0,0,0.18)");
    context.fillStyle = settings.colors.surface;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.fillStyle = shine;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.fillStyle = "rgba(255,255,255,0.18)";
    for (let y = 8; y < canvas.height; y += 16) for (let x = (y / 16) % 2 ? 8 : 0; x < canvas.width; x += 16) context.fillRect(x, y, 2, 2);
    context.fillStyle = "rgba(255,255,255,0.92)";
    context.font = "bold 38px sans-serif";
    context.textAlign = "center";
    context.fillText("Raspe aqui", canvas.width / 2, canvas.height / 2 + 13);
  }, [settings.colors.surface]);

  const scratchedPercent = () => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return 0;
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
    let transparent = 0;
    for (let index = 3; index < pixels.length; index += 4 * 16) if (pixels[index] === 0) transparent += 1;
    return (transparent / (pixels.length / (4 * 16))) * 100;
  };

  const toCanvasPoint = (canvas: HTMLCanvasElement, clientX: number, clientY: number) => {
    const bounds = canvas.getBoundingClientRect();
    return { x: ((clientX - bounds.left) / bounds.width) * canvas.width, y: ((clientY - bounds.top) / bounds.height) * canvas.height };
  };

  // Risca do último ponto até o atual: dedo rápido deixa um traço contínuo, não bolinhas soltas.
  const scratchAt = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context || !result || isFinishedRef.current) return;
    const point = toCanvasPoint(canvas, clientX, clientY);
    const from = lastPointRef.current ?? point;
    context.globalCompositeOperation = "destination-out";
    context.lineCap = "round";
    context.lineJoin = "round";
    context.lineWidth = BRUSH_RADIUS * 2;
    context.beginPath();
    context.moveTo(from.x, from.y);
    context.lineTo(point.x, point.y);
    context.stroke();
    context.beginPath();
    context.arc(point.x, point.y, BRUSH_RADIUS, 0, Math.PI * 2);
    context.fill();
    lastPointRef.current = point;
    movesSinceCheckRef.current += 1;
    if (movesSinceCheckRef.current < CHECK_EVERY_MOVES) return;
    movesSinceCheckRef.current = 0;
    if (scratchedPercent() > REVEAL_PERCENT) {
      isFinishedRef.current = true;
      context.clearRect(0, 0, canvas.width, canvas.height);
      window.setTimeout(() => onFinished(result), 1200);
    }
  };

  const stopScratching = () => {
    isDrawingRef.current = false;
    lastPointRef.current = null;
  };

  const handlePointerDown = async (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (isDisabled) return;
    isDrawingRef.current = true;
    lastPointRef.current = null;
    if (!result && !isLoading) {
      setIsLoading(true);
      const played = await onPlay().catch(() => null);
      setIsLoading(false);
      if (!played) {
        isDrawingRef.current = false;
        return;
      }
      setResult(played);
      return;
    }
    scratchAt(event.clientX, event.clientY);
  };

  const prizeImage = mediaUrl(result?.prize.imageUrl);

  return (
    <div className="flex flex-col items-center gap-6">
      <div className="relative overflow-hidden rounded-3xl bg-white shadow-2xl" style={{ width: "min(86cqw, 520px)", aspectRatio: "4 / 3" }}>
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center text-slate-900">
          {result ? (
            <>
              {prizeImage ? <img src={prizeImage} alt="" className="max-h-32 object-contain" /> : null}
              <p className="text-3xl font-extrabold" style={{ fontFamily: settings.fontFamily ?? undefined }}>
                {result.prize.isLosing ? settings.texts.loseTitle : result.prize.name}
              </p>
            </>
          ) : (
            <p className="text-lg text-slate-500">{isLoading ? "Sorteando…" : ""}</p>
          )}
        </div>
        <canvas
          ref={canvasRef}
          width={520}
          height={390}
          className="absolute inset-0 size-full touch-none"
          onPointerDown={handlePointerDown}
          onPointerMove={(event) => {
            if (!isDrawingRef.current) return;
            // O navegador junta vários toques num evento só: usa todos para o traço sair liso.
            const points = typeof event.nativeEvent.getCoalescedEvents === "function" ? event.nativeEvent.getCoalescedEvents() : [];
            if (points.length === 0) return scratchAt(event.clientX, event.clientY);
            for (const point of points) scratchAt(point.clientX, point.clientY);
          }}
          onPointerUp={stopScratching}
          onPointerLeave={stopScratching}
          onPointerCancel={stopScratching}
        />
      </div>
      <p className="text-xl font-semibold" style={{ color: settings.colors.text }}>
        {result ? "Continue raspando!" : "Toque e raspe com o dedo"}
      </p>
    </div>
  );
}
