"use client";

import { useState } from "react";
import { mediaUrl } from "../../lib/media-url";
import type { GameRendererProps, PlayResult } from "../../lib/play-types";

// Baú (spec 0204). Nove baús fechados (3 fileiras de 3) balançando; o escolhido abre com luz por dentro e mostra o resultado
// num popover. O prêmio já vem decidido do servidor (RF-9): o baú escolhido só revela.

const CHEST_COUNT = 9;
const CHESTS_PER_ROW = 3;
const CHEST_CLOSED_SRC = "/play/chest-closed.png";
const CHEST_OPEN_SRC = "/play/chest-open.png";
const OPEN_TO_POPOVER_MS = 1300;

const CHEST_STYLES = `
@keyframes play-chest-shake {
  0%, 62%, 100% { transform: rotate(0deg) translateY(0); }
  66% { transform: rotate(-4deg) translateY(-2px); }
  70% { transform: rotate(4deg) translateY(-4px); }
  74% { transform: rotate(-3deg) translateY(-2px); }
  78% { transform: rotate(3deg) translateY(-1px); }
  82% { transform: rotate(-1.5deg); }
  86% { transform: rotate(1deg); }
}
@keyframes play-chest-glow { 0%, 100% { opacity: 0.75; transform: translate(-50%, -50%) scale(0.95); } 50% { opacity: 1; transform: translate(-50%, -50%) scale(1.08); } }
@keyframes play-chest-rays { from { transform: translate(-50%, -50%) rotate(0deg); } to { transform: translate(-50%, -50%) rotate(360deg); } }
@keyframes play-chest-pop { 0% { opacity: 0; transform: scale(0.85); } 100% { opacity: 1; transform: scale(1); } }
@keyframes play-chest-burst { 0% { opacity: 0; transform: translate(-50%, -50%) scale(0.3); } 35% { opacity: 1; } 100% { opacity: 0.85; transform: translate(-50%, -50%) scale(1); } }
`;

/** Popover ao lado do baú aberto, sem cobrir a luz: última coluna abre para a esquerda, as outras para a direita. */
function popoverPlacement(index: number): string {
  const column = index % CHESTS_PER_ROW;
  return column === CHESTS_PER_ROW - 1 ? "right-[92%]" : "left-[92%]";
}

export function ChestGame({ settings, onPlay, onFinished, isDisabled }: GameRendererProps) {
  const [openedIndex, setOpenedIndex] = useState<number | null>(null);
  const [result, setResult] = useState<PlayResult | null>(null);
  const [isPopoverVisible, setIsPopoverVisible] = useState(false);
  const [loadingIndex, setLoadingIndex] = useState<number | null>(null);

  const handleChoose = async (index: number) => {
    if (isDisabled || loadingIndex !== null || openedIndex !== null) return;
    setLoadingIndex(index);
    const played = await onPlay().catch(() => null);
    setLoadingIndex(null);
    if (!played) return;
    setResult(played);
    setOpenedIndex(index);
    window.setTimeout(() => setIsPopoverVisible(true), OPEN_TO_POPOVER_MS);
  };

  const isWin = Boolean(result && !result.prize.isLosing);
  const prizeImage = mediaUrl(result?.prize.imageUrl);

  return (
    <div className="flex w-full flex-col items-center gap-8">
      <style>{CHEST_STYLES}</style>
      <p className="text-3xl font-extrabold" style={{ color: settings.colors.text }}>
        {loadingIndex !== null ? "Abrindo…" : openedIndex === null ? "Escolha um baú" : ""}
      </p>
      <div className="grid w-[min(92cqw,calc((100cqh-180px)*1.25),860px)] grid-cols-3 items-end gap-x-6 gap-y-3 md:gap-x-10">
        {Array.from({ length: CHEST_COUNT }, (_, index) => {
          const isOpened = openedIndex === index;
          const isOther = openedIndex !== null && !isOpened;
          return (
            <div key={index} className="relative flex justify-center">
              <button
                type="button"
                onClick={() => handleChoose(index)}
                disabled={isDisabled || loadingIndex !== null || openedIndex !== null}
                className="relative w-full outline-none transition-opacity duration-500 disabled:cursor-default"
                style={{ opacity: isOther ? 0.35 : 1 }}
                aria-label={`Baú ${index + 1}`}
              >
                {isOpened ? (
                  <>
                    {/* Luz saindo de dentro do baú: raios girando atrás e brilho forte na boca. Perdeu: luz fraca e cinza. */}
                    <span
                      className="pointer-events-none absolute left-1/2 top-[38%] block aspect-square w-[200%]"
                      style={{ animation: isWin ? "play-chest-burst 900ms ease-out both" : undefined }}
                    >
                    <span
                      className="pointer-events-none absolute left-1/2 top-1/2 block size-full"
                      style={{
                        background: isWin
                          ? "conic-gradient(from 0deg, transparent 0 6%, rgba(255,244,190,1) 8% 12%, transparent 14% 22%, rgba(255,236,160,0.9) 24% 27%, transparent 29% 39%, rgba(255,244,190,1) 41% 45%, transparent 47% 56%, rgba(255,236,160,0.9) 58% 61%, transparent 63% 72%, rgba(255,244,190,1) 74% 78%, transparent 80% 89%, rgba(255,236,160,0.9) 91% 94%, transparent 96%)"
                          : "none",
                        animation: isWin ? "play-chest-rays 8s linear infinite" : undefined,
                        maskImage: "radial-gradient(circle, black 12%, transparent 62%)",
                        WebkitMaskImage: "radial-gradient(circle, black 12%, transparent 62%)",
                      }}
                    />
                    </span>
                    <span
                      className="pointer-events-none absolute left-1/2 top-[38%] block aspect-square w-[140%] rounded-full blur-xl"
                      style={{
                        background: isWin
                          ? "radial-gradient(circle, rgba(255,255,235,1) 0%, rgba(255,214,90,0.95) 28%, rgba(255,170,30,0.45) 50%, transparent 70%)"
                          : "radial-gradient(circle, rgba(226,232,240,0.6) 0%, transparent 60%)",
                        animation: "play-chest-glow 1.4s ease-in-out infinite",
                      }}
                    />
                  </>
                ) : null}
                <img
                  src={isOpened ? CHEST_OPEN_SRC : CHEST_CLOSED_SRC}
                  alt=""
                  draggable={false}
                  className="relative mx-auto w-full select-none drop-shadow-[0_18px_24px_rgba(0,0,0,0.45)]"
                  style={{
                    animation: openedIndex === null ? `play-chest-shake ${loadingIndex === index ? "0.6s" : "2.4s"} ease-in-out ${loadingIndex === index ? "0s" : `${index * 0.45}s`} infinite` : undefined,
                    transformOrigin: "50% 90%",
                  }}
                />
                {isOpened && isWin ? (
                  <span
                    className="pointer-events-none absolute left-1/2 top-[44%] block h-[22%] w-[78%] rounded-full blur-md"
                    style={{ background: "radial-gradient(ellipse, rgba(255,255,220,0.95) 0%, rgba(255,210,80,0.7) 45%, transparent 75%)", mixBlendMode: "screen", animation: "play-chest-glow 1.4s ease-in-out infinite" }}
                  />
                ) : null}
              </button>

              {isOpened && result && isPopoverVisible ? (
                <div
                  role="dialog"
                  aria-live="polite"
                  className={`absolute top-1/2 z-20 -mt-24 w-[min(44cqw,300px)] rounded-3xl bg-white p-5 text-center text-slate-900 shadow-2xl ${popoverPlacement(index)}`}
                  style={{ animation: "play-chest-pop 320ms ease-out both" }}
                >
                  <p className="text-2xl font-extrabold">{isWin ? settings.texts.winTitle : settings.texts.loseTitle}</p>
                  {isWin && prizeImage ? <img src={prizeImage} alt="" className="mx-auto mt-3 max-h-24 object-contain" /> : null}
                  {isWin ? <p className="mt-2 text-xl font-bold">{result.prize.name}</p> : null}
                  {isWin ? <p className="mt-2 text-sm text-slate-600">{settings.texts.resultHint}</p> : null}
                  <button
                    type="button"
                    onClick={() => onFinished(result)}
                    className="mt-4 rounded-full px-8 py-3 text-lg font-bold"
                    style={{ backgroundColor: settings.colors.button, color: settings.colors.buttonText }}
                  >
                    Concluir
                  </button>
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}
