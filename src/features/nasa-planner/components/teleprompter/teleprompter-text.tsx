"use client";

import {
  useEffect,
  useRef,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { MoveIcon, MoveHorizontalIcon, MoveVerticalIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  useTeleprompterSettings,
  type TextBoxRect,
} from "./use-teleprompter-settings";

// Texto rolando por cima da câmera (spec 0177, RF-2/RF-5/RF-6). A rolagem anda
// por requestAnimationFrame mexendo no transform, sem re-render (RNF-3).

const PIXELS_PER_SECOND_PER_SPEED = 14;
const MIN_BOX_PERCENT = 15;

interface TeleprompterTextProps {
  text: string;
  isPlaying: boolean;
  /** Muda quando a rolagem deve voltar ao começo (nova tomada). */
  restartKey: number;
  canAdjustBox: boolean;
}

type DragMode = "move" | "width" | "height";

export function TeleprompterText({
  text,
  isPlaying,
  restartKey,
  canAdjustBox,
}: TeleprompterTextProps) {
  const { fontSize, align, mirror, speed, holdToPause, textBox, set } =
    useTeleprompterSettings();
  const contentRef = useRef<HTMLDivElement | null>(null);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const offsetRef = useRef(0);
  const isHeldRef = useRef(false);
  const speedRef = useRef(speed);
  speedRef.current = speed;

  useEffect(() => {
    offsetRef.current = 0;
    if (contentRef.current)
      contentRef.current.style.transform = "translateY(0px)";
  }, [restartKey]);

  useEffect(() => {
    if (!isPlaying) return;
    let lastTimestamp: number | null = null;
    let frame = requestAnimationFrame(function step(timestamp) {
      const elapsedSeconds =
        lastTimestamp === null ? 0 : (timestamp - lastTimestamp) / 1000;
      lastTimestamp = timestamp;
      const content = contentRef.current;
      const viewport = viewportRef.current;
      if (content && viewport && !isHeldRef.current) {
        const maxOffset = Math.max(
          0,
          content.scrollHeight - viewport.clientHeight * 0.3,
        );
        offsetRef.current = Math.min(
          maxOffset,
          offsetRef.current +
            elapsedSeconds * speedRef.current * PIXELS_PER_SECOND_PER_SPEED,
        );
        content.style.transform = `translateY(${-offsetRef.current}px)`;
      }
      frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, [isPlaying]);

  const setHeld = (isHeld: boolean) => {
    if (holdToPause) isHeldRef.current = isHeld;
  };

  const startBoxDrag =
    (mode: DragMode) => (event: ReactPointerEvent<HTMLButtonElement>) => {
      event.preventDefault();
      event.stopPropagation();
      const startX = event.clientX;
      const startY = event.clientY;
      const startBox: TextBoxRect = { ...textBox };
      const onMove = (moveEvent: PointerEvent) => {
        const deltaXPercent =
          ((moveEvent.clientX - startX) / window.innerWidth) * 100;
        const deltaYPercent =
          ((moveEvent.clientY - startY) / window.innerHeight) * 100;
        const clamp = (value: number, min: number, max: number) =>
          Math.min(max, Math.max(min, value));
        if (mode === "move") {
          set({
            textBox: {
              ...startBox,
              left: clamp(
                startBox.left + deltaXPercent,
                0,
                100 - startBox.width,
              ),
              top: clamp(
                startBox.top + deltaYPercent,
                0,
                100 - startBox.height,
              ),
            },
          });
        } else if (mode === "width") {
          set({
            textBox: {
              ...startBox,
              width: clamp(
                startBox.width + deltaXPercent,
                MIN_BOX_PERCENT,
                100 - startBox.left,
              ),
            },
          });
        } else {
          set({
            textBox: {
              ...startBox,
              height: clamp(
                startBox.height + deltaYPercent,
                MIN_BOX_PERCENT,
                100 - startBox.top,
              ),
            },
          });
        }
      };
      const onUp = () => {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
      };
      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
    };

  const mirrorTransform =
    mirror === "horizontal"
      ? "scaleX(-1)"
      : mirror === "vertical"
        ? "scaleY(-1)"
        : undefined;

  return (
    <div
      className="absolute"
      style={{
        top: `${textBox.top}%`,
        left: `${textBox.left}%`,
        width: `${textBox.width}%`,
        height: `${textBox.height}%`,
      }}
    >
      <div
        ref={viewportRef}
        className="relative size-full touch-none select-none overflow-hidden rounded-xl bg-black/45"
        style={{ transform: mirrorTransform }}
        onPointerDown={() => setHeld(true)}
        onPointerUp={() => setHeld(false)}
        onPointerLeave={() => setHeld(false)}
        onPointerCancel={() => setHeld(false)}
        onContextMenu={(event) => event.preventDefault()}
      >
        <div
          ref={contentRef}
          className="whitespace-pre-wrap px-3 py-4 font-medium leading-snug text-white will-change-transform"
          style={{
            fontSize: `${fontSize}pt`,
            textAlign: align,
            textShadow: "0 1px 3px rgba(0,0,0,0.8)",
          }}
        >
          {text.trim() || "Escreva o texto aqui pelo lápis."}
        </div>
      </div>

      {canAdjustBox && (
        <div className="absolute -bottom-12 left-0 flex gap-2">
          <BoxHandle
            label="Mudar a largura do texto"
            onPointerDown={startBoxDrag("width")}
          >
            <MoveHorizontalIcon className="size-5" />
          </BoxHandle>
          <BoxHandle
            label="Mudar a altura do texto"
            onPointerDown={startBoxDrag("height")}
          >
            <MoveVerticalIcon className="size-5" />
          </BoxHandle>
          <BoxHandle label="Mover o texto" onPointerDown={startBoxDrag("move")}>
            <MoveIcon className="size-5" />
          </BoxHandle>
        </div>
      )}
    </div>
  );
}

function BoxHandle({
  label,
  children,
  onPointerDown,
}: {
  label: string;
  children: React.ReactNode;
  onPointerDown: (event: ReactPointerEvent<HTMLButtonElement>) => void;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onPointerDown={onPointerDown}
      className={cn(
        "flex size-10 touch-none items-center justify-center rounded-xl bg-black/60 text-white backdrop-blur",
      )}
    >
      {children}
    </button>
  );
}
