"use client";

import type { PlayGameSettings } from "../../lib/play-settings";

export function DrawRetry({ settings, onRetry }: { settings: Pick<PlayGameSettings, "colors">; onRetry: () => void }) {
  return (
    <div className="flex flex-col items-center gap-3 text-center" style={{ color: settings.colors.text }}>
      <p className="text-xl font-semibold">Não conseguimos falar com o servidor. Seu jogo está guardado.</p>
      <button type="button" onClick={onRetry} className="rounded-full px-10 py-4 text-xl font-bold shadow-lg active:scale-95" style={{ backgroundColor: settings.colors.button, color: settings.colors.buttonText }}>
        Tentar de novo
      </button>
    </div>
  );
}
