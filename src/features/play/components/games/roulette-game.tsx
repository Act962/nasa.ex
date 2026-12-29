"use client";

import { useState } from "react";
import { mediaUrl } from "../../lib/media-url";
import type { GameRendererProps } from "../../lib/play-types";

// Roleta (spec 0204). A fatia sorteada vem do servidor; a roda só gira até ela.

const SPIN_MS = 5200;
const FALLBACK_COLORS = ["#2563eb", "#f59e0b", "#10b981", "#ef4444", "#8b5cf6", "#0ea5e9"];

function slicePath(index: number, total: number, radius: number) {
  const start = (index / total) * 2 * Math.PI - Math.PI / 2;
  const end = ((index + 1) / total) * 2 * Math.PI - Math.PI / 2;
  const largeArc = end - start > Math.PI ? 1 : 0;
  const startPoint = [radius + radius * Math.cos(start), radius + radius * Math.sin(start)];
  const endPoint = [radius + radius * Math.cos(end), radius + radius * Math.sin(end)];
  return `M ${radius} ${radius} L ${startPoint[0]} ${startPoint[1]} A ${radius} ${radius} 0 ${largeArc} 1 ${endPoint[0]} ${endPoint[1]} Z`;
}

/** Espaço livre em volta do centro da roleta, para o nome não encostar no miolo. */
const HUB_CLEARANCE = 32;

export function RouletteGame({ prizes, settings, onPlay, onFinished, isDisabled }: GameRendererProps) {
  const [rotation, setRotation] = useState(0);
  const [isSpinning, setIsSpinning] = useState(false);
  const total = Math.max(prizes.length, 1);
  const radius = 160;
  const sliceAngle = 360 / total;

  const handleSpin = async () => {
    if (isSpinning || isDisabled) return;
    setIsSpinning(true);
    const result = await onPlay().catch(() => null);
    if (!result) {
      setIsSpinning(false);
      return;
    }
    const targetIndex = Math.max(0, prizes.findIndex((prize) => prize.id === result.prize.id));
    // Ponteiro no topo: gira para que o meio da fatia sorteada pare embaixo dele.
    const targetAngle = 360 - (targetIndex * sliceAngle + sliceAngle / 2);
    const jitter = (Math.random() - 0.5) * sliceAngle * 0.6;
    const nextRotation = rotation - (rotation % 360) + 360 * 6 + targetAngle + jitter;
    setRotation(nextRotation);
    window.setTimeout(() => {
      setIsSpinning(false);
      onFinished(result);
    }, SPIN_MS + 200);
  };

  return (
    <div className="flex flex-col items-center gap-8">
      <div className="relative" style={{ width: "min(78cqw, 62cqh)", aspectRatio: "1" }}>
        <div
          className="absolute left-1/2 top-[-14px] z-10 size-0 -translate-x-1/2 border-x-[16px] border-t-[30px] border-x-transparent drop-shadow-lg"
          style={{ borderTopColor: settings.colors.button }}
        />
        <svg
          viewBox={`0 0 ${radius * 2} ${radius * 2}`}
          className="size-full rounded-full shadow-2xl"
          style={{ transform: `rotate(${rotation}deg)`, transition: isSpinning ? `transform ${SPIN_MS}ms cubic-bezier(0.12, 0.8, 0.18, 1)` : "none" }}
        >
          {prizes.map((prize, index) => {
            const color = prize.color ?? FALLBACK_COLORS[index % FALLBACK_COLORS.length];
            const labelAngle = index * sliceAngle + sliceAngle / 2;
            const image = mediaUrl(prize.imageUrl);
            return (
              <g key={prize.id}>
                <path d={slicePath(index, total, radius)} fill={color} stroke="#ffffff" strokeWidth={2} />
                <g transform={`rotate(${labelAngle} ${radius} ${radius})`}>
                  {image ? (
                    <image href={image} x={radius - 18} y={26} width={36} height={36} preserveAspectRatio="xMidYMid slice" />
                  ) : null}
                  {/* Nome no sentido do raio, do centro para a borda, no meio da fatia. */}
                  <text
                    x={radius}
                    y={(radius - HUB_CLEARANCE + (image ? 70 : 18)) / 2}
                    transform={`rotate(${labelAngle > 180 ? 90 : -90} ${radius} ${(radius - HUB_CLEARANCE + (image ? 70 : 18)) / 2})`}
                    fill={settings.colors.text}
                    fontSize={prizes.length > 8 ? 11 : 14}
                    fontWeight={700}
                    textAnchor="middle"
                    dominantBaseline="middle"
                    style={{ fontFamily: settings.fontFamily ?? undefined }}
                  >
                    {prize.name.length > 18 ? `${prize.name.slice(0, 17)}…` : prize.name}
                  </text>
                </g>
              </g>
            );
          })}
          <circle cx={radius} cy={radius} r={22} fill="#ffffff" stroke={settings.colors.primary} strokeWidth={6} />
        </svg>
      </div>
      <button
        type="button"
        onClick={handleSpin}
        disabled={isSpinning || isDisabled}
        className="rounded-full px-12 py-5 text-2xl font-extrabold shadow-xl transition active:scale-95 disabled:opacity-60"
        style={{ backgroundColor: settings.colors.button, color: settings.colors.buttonText }}
      >
        {isSpinning ? "Girando…" : "Girar"}
      </button>
    </div>
  );
}
