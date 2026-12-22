"use client";

// Quadro de assinatura com traço suave e modo tela cheia/paisagem (spec 0189, RF-2 e RF-3).
import { useCallback, useEffect, useRef, useState } from "react";
import { Eraser, Maximize2, Minimize2, RotateCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type StrokePoint = { x: number; y: number; width: number };
type Stroke = StrokePoint[];

// Pontos guardados na proporção da largura: o traço se redesenha igual no quadro pequeno e na tela cheia.
const EXPORT_WIDTH = 900;
const EXPORT_HEIGHT = 300;
const MIN_WIDTH = 1.4;
const MAX_WIDTH = 3.6;
const INK_COLOR = "#111827";

interface SignaturePadProps {
  onChange: (dataUrl: string | null) => void;
  disabled?: boolean;
  className?: string;
}

function strokeWidthForSpeed(distance: number, elapsedMs: number, pressure: number): number {
  const speed = distance / Math.max(elapsedMs, 1);
  const bySpeed = MAX_WIDTH - Math.min(speed * 1.6, MAX_WIDTH - MIN_WIDTH);
  // Caneta com pressão real (stylus) engrossa o traço; dedo e mouse informam 0,5.
  const pressureFactor = pressure > 0 && pressure !== 0.5 ? 0.6 + pressure * 0.8 : 1;
  return Math.max(MIN_WIDTH, Math.min(MAX_WIDTH, bySpeed * pressureFactor));
}

function drawStrokes(
  context: CanvasRenderingContext2D,
  strokes: Stroke[],
  width: number,
  height: number,
  logicalHeightRatio: number,
) {
  context.clearRect(0, 0, width, height);
  context.lineCap = "round";
  context.lineJoin = "round";
  context.strokeStyle = INK_COLOR;
  context.fillStyle = INK_COLOR;
  // Centraliza verticalmente quando a proporção do quadro muda (pequeno x tela cheia).
  const offsetY = (height - width * logicalHeightRatio) / 2;
  const toCanvas = (point: StrokePoint) => ({ x: point.x * width, y: point.y * width + offsetY });
  const scale = width / EXPORT_WIDTH;

  for (const stroke of strokes) {
    if (stroke.length === 1) {
      const dot = toCanvas(stroke[0]);
      context.beginPath();
      context.arc(dot.x, dot.y, (stroke[0].width * scale) / 2, 0, Math.PI * 2);
      context.fill();
      continue;
    }
    for (let index = 1; index < stroke.length; index++) {
      const previous = toCanvas(stroke[index - 1]);
      const current = toCanvas(stroke[index]);
      const beforePrevious = index > 1 ? toCanvas(stroke[index - 2]) : previous;
      const startX = (beforePrevious.x + previous.x) / 2;
      const startY = (beforePrevious.y + previous.y) / 2;
      const endX = (previous.x + current.x) / 2;
      const endY = (previous.y + current.y) / 2;
      context.beginPath();
      context.lineWidth = Math.max(0.8, stroke[index].width * scale);
      context.moveTo(index > 1 ? startX : previous.x, index > 1 ? startY : previous.y);
      context.quadraticCurveTo(previous.x, previous.y, endX, endY);
      context.stroke();
    }
  }
}

function exportStrokes(strokes: Stroke[], logicalHeightRatio: number): string | null {
  if (strokes.length === 0) return null;
  const canvas = document.createElement("canvas");
  canvas.width = EXPORT_WIDTH;
  canvas.height = EXPORT_HEIGHT;
  const context = canvas.getContext("2d");
  if (!context) return null;
  drawStrokes(context, strokes, EXPORT_WIDTH, EXPORT_HEIGHT, logicalHeightRatio);
  return canvas.toDataURL("image/png");
}

const isTouchDevice = () =>
  typeof window !== "undefined" && window.matchMedia?.("(pointer: coarse)").matches;

const isLandscape = () => typeof window !== "undefined" && window.innerWidth > window.innerHeight;

export function SignaturePad({ onChange, disabled, className }: SignaturePadProps) {
  const inlineCanvasRef = useRef<HTMLCanvasElement>(null);
  const expandedCanvasRef = useRef<HTMLCanvasElement>(null);
  const strokesRef = useRef<Stroke[]>([]);
  const activePointerRef = useRef<number | null>(null);
  const lastPointRef = useRef<{ x: number; y: number; time: number } | null>(null);
  // Proporção altura/largura do quadro onde a assinatura começou: base para redesenhar em outro tamanho.
  const logicalRatioRef = useRef(EXPORT_HEIGHT / EXPORT_WIDTH);
  const [isExpanded, setIsExpanded] = useState(false);
  const [hasInk, setHasInk] = useState(false);
  const [showRotateHint, setShowRotateHint] = useState(false);

  const currentCanvas = useCallback(
    () => (isExpanded ? expandedCanvasRef.current : inlineCanvasRef.current),
    [isExpanded],
  );

  const redraw = useCallback(() => {
    const canvas = currentCanvas();
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    const pixelRatio = window.devicePixelRatio || 1;
    canvas.width = Math.round(rect.width * pixelRatio);
    canvas.height = Math.round(rect.height * pixelRatio);
    const context = canvas.getContext("2d");
    if (!context) return;
    context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    drawStrokes(context, strokesRef.current, rect.width, rect.height, logicalRatioRef.current);
  }, [currentCanvas]);

  useEffect(() => {
    redraw();
    const canvas = currentCanvas();
    if (!canvas) return;
    const observer = new ResizeObserver(() => redraw());
    observer.observe(canvas);
    return () => observer.disconnect();
  }, [redraw, currentCanvas]);

  const closeExpanded = useCallback(() => {
    setIsExpanded(false);
    if (document.fullscreenElement) document.exitFullscreen().catch(() => undefined);
    try {
      screen.orientation?.unlock?.();
    } catch {
      // Navegadores sem suporte (iOS) simplesmente ignoram.
    }
  }, []);

  const openExpanded = useCallback(async () => {
    setIsExpanded(true);
    setShowRotateHint(isTouchDevice() && !isLandscape());
    try {
      await document.documentElement.requestFullscreen?.();
      const orientation = screen.orientation as ScreenOrientation & { lock?: (mode: string) => Promise<void> };
      await orientation.lock?.("landscape");
    } catch {
      // iOS não deixa travar a orientação: o aviso pede para girar o celular.
    }
  }, []);

  // Girar o celular para paisagem abre o quadro grande sozinho (RF-3).
  useEffect(() => {
    const handleOrientation = () => {
      if (!isTouchDevice() || disabled) return;
      if (isLandscape()) {
        setShowRotateHint(false);
        setIsExpanded(true);
      }
    };
    window.addEventListener("orientationchange", handleOrientation);
    window.addEventListener("resize", handleOrientation);
    return () => {
      window.removeEventListener("orientationchange", handleOrientation);
      window.removeEventListener("resize", handleOrientation);
    };
  }, [disabled]);

  const toLogicalPoint = (canvas: HTMLCanvasElement, clientX: number, clientY: number) => {
    const rect = canvas.getBoundingClientRect();
    const offsetY = (rect.height - rect.width * logicalRatioRef.current) / 2;
    return { x: (clientX - rect.left) / rect.width, y: (clientY - rect.top - offsetY) / rect.width };
  };

  const appendPoint = (canvas: HTMLCanvasElement, event: PointerEvent | React.PointerEvent) => {
    const stroke = strokesRef.current[strokesRef.current.length - 1];
    if (!stroke) return;
    const rect = canvas.getBoundingClientRect();
    const now = performance.now();
    const last = lastPointRef.current;
    const distance = last ? Math.hypot(event.clientX - last.x, event.clientY - last.y) : 0;
    // Ignora tremidas abaixo de meio pixel: deixa o traço limpo sem perder detalhe.
    if (last && distance < 0.5) return;
    const width = last
      ? strokeWidthForSpeed((distance / rect.width) * EXPORT_WIDTH, now - last.time, event.pressure)
      : (MIN_WIDTH + MAX_WIDTH) / 2;
    const logical = toLogicalPoint(canvas, event.clientX, event.clientY);
    stroke.push({ ...logical, width });
    lastPointRef.current = { x: event.clientX, y: event.clientY, time: now };
  };

  const handlePointerDown = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (disabled || activePointerRef.current !== null) return;
    event.preventDefault();
    const canvas = event.currentTarget;
    canvas.setPointerCapture(event.pointerId);
    activePointerRef.current = event.pointerId;
    if (strokesRef.current.length === 0) {
      const rect = canvas.getBoundingClientRect();
      logicalRatioRef.current = Math.min(rect.height / rect.width, 0.6);
    }
    lastPointRef.current = null;
    strokesRef.current.push([]);
    appendPoint(canvas, event);
    redraw();
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (activePointerRef.current !== event.pointerId) return;
    event.preventDefault();
    const canvas = event.currentTarget;
    // Eventos agrupados pelo navegador entre dois quadros: sem eles o traço rápido sai em linhas retas.
    const coalesced = event.nativeEvent.getCoalescedEvents?.() ?? [];
    if (coalesced.length > 0) coalesced.forEach((pointerEvent) => appendPoint(canvas, pointerEvent));
    else appendPoint(canvas, event);
    redraw();
  };

  const handlePointerUp = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (activePointerRef.current !== event.pointerId) return;
    activePointerRef.current = null;
    lastPointRef.current = null;
    const hasStrokes = strokesRef.current.some((stroke) => stroke.length > 0);
    setHasInk(hasStrokes);
    onChange(hasStrokes ? exportStrokes(strokesRef.current, logicalRatioRef.current) : null);
  };

  const clear = () => {
    strokesRef.current = [];
    logicalRatioRef.current = EXPORT_HEIGHT / EXPORT_WIDTH;
    setHasInk(false);
    onChange(null);
    redraw();
  };

  const canvasProps = {
    onPointerDown: handlePointerDown,
    onPointerMove: handlePointerMove,
    onPointerUp: handlePointerUp,
    onPointerCancel: handlePointerUp,
    className: "w-full h-full touch-none select-none cursor-crosshair",
    "aria-label": "Área para desenhar a assinatura",
  };

  return (
    <div className={cn("space-y-2", className)}>
      <div className="relative rounded-xl border-2 border-dashed border-foreground/25 bg-white h-44 sm:h-52">
        {!isExpanded && <canvas ref={inlineCanvasRef} {...canvasProps} />}
        {!hasInk && !isExpanded && (
          <span className="pointer-events-none absolute inset-0 flex items-center justify-center text-sm text-gray-400">
            Assine aqui com o dedo ou o mouse
          </span>
        )}
        <div className="pointer-events-none absolute left-6 right-6 bottom-10 border-b border-gray-300" />
      </div>
      <div className="flex items-center justify-between gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={clear} disabled={disabled || !hasInk}>
          <Eraser className="size-4" /> Limpar
        </Button>
        <Button type="button" variant="outline" size="sm" onClick={openExpanded} disabled={disabled}>
          <Maximize2 className="size-4" /> Ampliar
        </Button>
      </div>

      {isExpanded && (
        <div className="fixed inset-0 z-[100] flex flex-col bg-white">
          <div className="flex items-center justify-between gap-2 border-b px-4 py-2">
            <span className="text-sm font-medium text-gray-700">Assine no espaço abaixo</span>
            <div className="flex gap-2">
              <Button type="button" variant="ghost" size="sm" onClick={clear} disabled={!hasInk}>
                <Eraser className="size-4" /> Limpar
              </Button>
              <Button type="button" size="sm" onClick={closeExpanded}>
                <Minimize2 className="size-4" /> Concluir
              </Button>
            </div>
          </div>
          <div className="relative flex-1">
            <canvas ref={expandedCanvasRef} {...canvasProps} />
            <div className="pointer-events-none absolute left-10 right-10 bottom-[22%] border-b border-gray-300" />
            {showRotateHint && !hasInk && (
              <span className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-2 text-sm text-gray-400">
                <RotateCw className="size-6" /> Gire o celular para ter mais espaço
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
