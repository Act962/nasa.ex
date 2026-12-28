"use client";

import { useMemo, useRef, useState } from "react";
import type { GameRendererProps } from "../../lib/play-types";
import { PLINKO_ROWS, PLINKO_SLOTS, buildPlinkoSlots, plinkoPathToPrize } from "../../lib/plinko-path";

// Plinko (spec 0204). A bolinha cai quicando nos pinos até a casa do prêmio que o servidor sorteou.

const BOARD_WIDTH = 540;
const PEG_GAP_X = BOARD_WIDTH / (PLINKO_SLOTS + 1);
const PEG_GAP_Y = 52;
const TOP_OFFSET = 70;
const SLOT_HEIGHT = 74;
const BOARD_HEIGHT = TOP_OFFSET + PLINKO_ROWS * PEG_GAP_Y + SLOT_HEIGHT + 10;
const BALL_RADIUS = 13;
const PEG_RADIUS = 6;
const STEP_MS = 260;
const FALLBACK_COLORS = ["#2563eb", "#f59e0b", "#10b981", "#ef4444", "#8b5cf6", "#0ea5e9"];

type BallPoint = { x: number; y: number };

function pegsForRow(row: number): BallPoint[] {
  const count = row + 3;
  const rowWidth = (count - 1) * PEG_GAP_X;
  const startX = (BOARD_WIDTH - rowWidth) / 2;
  return Array.from({ length: count }, (_, index) => ({ x: startX + index * PEG_GAP_X, y: TOP_OFFSET + row * PEG_GAP_Y }));
}

function slotCenterX(slotIndex: number): number {
  return (slotIndex + 1) * PEG_GAP_X;
}

/** Pontos por onde a bolinha passa: entre os pinos de cada fileira, deslocando meia casa a cada esquerda/direita. */
function ballWaypoints(moves: ("L" | "R")[]): BallPoint[] {
  const points: BallPoint[] = [{ x: BOARD_WIDTH / 2, y: TOP_OFFSET - 44 }];
  let x = BOARD_WIDTH / 2;
  moves.forEach((move, row) => {
    x += move === "R" ? PEG_GAP_X / 2 : -PEG_GAP_X / 2;
    points.push({ x, y: TOP_OFFSET + row * PEG_GAP_Y + PEG_GAP_Y / 2 });
  });
  points.push({ x, y: TOP_OFFSET + PLINKO_ROWS * PEG_GAP_Y + SLOT_HEIGHT / 2 });
  return points;
}

export function PlinkoGame({ prizes, settings, onPlay, onFinished, isDisabled }: GameRendererProps) {
  const slots = useMemo(() => buildPlinkoSlots(prizes), [prizes]);
  const [ball, setBall] = useState<BallPoint | null>(null);
  const [landedSlot, setLandedSlot] = useState<number | null>(null);
  const [isDropping, setIsDropping] = useState(false);
  const frameRef = useRef<number | null>(null);

  const animate = (waypoints: BallPoint[], onDone: () => void) => {
    const startedAt = performance.now();
    const totalMs = (waypoints.length - 1) * STEP_MS;
    const tick = (now: number) => {
      // O primeiro quadro pode vir com horário um pouco anterior ao início: nunca deixa o tempo negativo.
      const elapsed = Math.min(Math.max(now - startedAt, 0), totalMs);
      const segment = Math.min(Math.floor(elapsed / STEP_MS), waypoints.length - 2);
      const progress = (elapsed - segment * STEP_MS) / STEP_MS;
      const from = waypoints[segment];
      const to = waypoints[segment + 1];
      // Quique: sobe um pouco no começo de cada trecho, como se batesse no pino.
      const bounce = Math.sin(progress * Math.PI) * 10;
      setBall({ x: from.x + (to.x - from.x) * progress, y: from.y + (to.y - from.y) * progress * progress - bounce });
      if (elapsed < totalMs) frameRef.current = requestAnimationFrame(tick);
      else onDone();
    };
    frameRef.current = requestAnimationFrame(tick);
  };

  const handleDrop = async () => {
    if (isDropping || isDisabled || slots.length === 0) return;
    setIsDropping(true);
    setLandedSlot(null);
    const played = await onPlay().catch(() => null);
    if (!played) {
      setIsDropping(false);
      return;
    }
    const { slotIndex, moves } = plinkoPathToPrize(slots, played.prize.id);
    animate(ballWaypoints(moves), () => {
      setLandedSlot(slotIndex);
      window.setTimeout(() => onFinished(played), 1300);
    });
  };

  return (
    <div className="flex flex-col items-center gap-5">
      <svg viewBox={`0 0 ${BOARD_WIDTH} ${BOARD_HEIGHT}`} className="w-[min(92cqw,calc((100cqh-220px)*0.84),620px)] drop-shadow-2xl">
        <rect x="0" y="0" width={BOARD_WIDTH} height={BOARD_HEIGHT} rx="28" fill="rgba(15,23,42,0.55)" stroke="rgba(255,255,255,0.25)" strokeWidth="2" />
        {Array.from({ length: PLINKO_ROWS }, (_, row) =>
          pegsForRow(row).map((peg, index) => <circle key={`${row}-${index}`} cx={peg.x} cy={peg.y} r={PEG_RADIUS} fill="rgba(255,255,255,0.9)" />),
        )}
        {slots.map((prize, slotIndex) => {
          const centerX = slotCenterX(slotIndex);
          const top = TOP_OFFSET + PLINKO_ROWS * PEG_GAP_Y - 8;
          const isLanded = landedSlot === slotIndex;
          const color = prize.color ?? FALLBACK_COLORS[slotIndex % FALLBACK_COLORS.length];
          return (
            <g key={slotIndex}>
              <rect
                x={centerX - PEG_GAP_X / 2 + 3}
                y={top}
                width={PEG_GAP_X - 6}
                height={SLOT_HEIGHT}
                rx="10"
                fill={prize.isLosing ? "#475569" : color}
                stroke={isLanded ? "#fff" : "transparent"}
                strokeWidth="4"
                style={{ transition: "transform 300ms", transformOrigin: `${centerX}px ${top + SLOT_HEIGHT}px`, transform: isLanded ? "scale(1.08)" : "none" }}
              />
              <foreignObject x={centerX - PEG_GAP_X / 2 + 3} y={top + 4} width={PEG_GAP_X - 6} height={SLOT_HEIGHT - 8}>
                <div lang="pt-BR" className="flex h-full items-center justify-center px-0.5 text-center text-[9px] font-bold leading-tight text-white" style={{ hyphens: "auto" }}>
                  {prize.isLosing ? "—" : prize.name}
                </div>
              </foreignObject>
            </g>
          );
        })}
        {ball ? <circle cx={ball.x} cy={ball.y} r={BALL_RADIUS} fill={settings.colors.button} stroke="#fff" strokeWidth="3" /> : null}
      </svg>
      <button
        type="button"
        onClick={handleDrop}
        disabled={isDropping || isDisabled}
        className="rounded-full px-12 py-4 text-2xl font-extrabold shadow-xl active:scale-95 disabled:opacity-60"
        style={{ backgroundColor: settings.colors.button, color: settings.colors.buttonText }}
      >
        {isDropping ? "Caindo…" : "Soltar a bolinha"}
      </button>
    </div>
  );
}
