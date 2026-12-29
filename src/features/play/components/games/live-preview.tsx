"use client";

import { QRCodeSVG } from "qrcode.react";
import type { GameRendererProps } from "../../lib/play-types";
import { BINGO_COLUMNS, BINGO_FREE_CELL, generateBingoCard } from "../../lib/bingo-card";

// Prévia do Bingo e da Adedonha no painel (spec 0205): a partida de verdade acontece no telão e nos celulares.

const SAMPLE_CARD = generateBingoCard(() => 0.37);

export function LivePreview({ type, settings }: GameRendererProps) {
  const color = settings.colors.button;
  return (
    <div className="flex w-full flex-col items-center gap-6">
      {type === "BINGO" ? (
        <div className="w-[min(70cqw,420px)] rounded-3xl bg-white p-3 text-slate-900 shadow-2xl">
          <div className="grid grid-cols-5 gap-1.5">
            {BINGO_COLUMNS.map((letter) => (
              <span key={letter} className="py-1 text-center text-2xl font-extrabold" style={{ color }}>
                {letter}
              </span>
            ))}
            {SAMPLE_CARD.flat().map((number, index) => (
              <span
                key={index}
                className={`flex aspect-square items-center justify-center rounded-xl text-2xl font-extrabold ${index % 4 === 0 || number === BINGO_FREE_CELL ? "text-white" : "bg-slate-100"}`}
                style={index % 4 === 0 || number === BINGO_FREE_CELL ? { backgroundColor: color } : undefined}
              >
                {number === BINGO_FREE_CELL ? "★" : number}
              </span>
            ))}
          </div>
        </div>
      ) : (
        <div className="flex flex-col items-center gap-4">
          <div className="flex size-40 items-center justify-center rounded-[2rem] bg-white text-8xl font-extrabold text-slate-900 shadow-2xl" style={{ boxShadow: `0 0 0 8px ${color}` }}>
            M
          </div>
          <p className="max-w-[80cqw] text-xl font-semibold">{settings.wordGame.categories.join(" · ")}</p>
        </div>
      )}
      <div className="flex items-center gap-3 rounded-2xl bg-white p-3 text-left text-slate-900 shadow-xl">
        <QRCodeSVG value="orbita-play-exemplo" size={72} />
        <div>
          <p className="text-xs font-semibold">No telão, as pessoas entram pelo QR</p>
          <p className="font-mono text-2xl font-extrabold tracking-widest">K7P2</p>
        </div>
      </div>
    </div>
  );
}
