"use client";

import { useEffect, useState } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { mediaUrl } from "../../lib/media-url";
import { puzzlePieceCount, type PlayGameSettings } from "../../lib/play-settings";
import { PUZZLE_PIECE_OPTIONS, PUZZLE_TOTEM_MAX_PIECES, puzzleGridFor } from "../../lib/puzzle-cut";
import { MediaField } from "./media-field";

// Ajustes do quebra-cabeça de verdade (spec 0209): imagem, quantidade de peças, giro, revelar e tempo máximo.

function useImageAspect(url: string | null) {
  const [aspect, setAspect] = useState<number | null>(null);
  useEffect(() => {
    if (!url) return;
    const image = new Image();
    image.onload = () => setAspect(image.naturalWidth / image.naturalHeight);
    image.src = url;
  }, [url]);
  return url ? aspect : null;
}

export function PuzzleSettingsSection({ settings, update }: { settings: PlayGameSettings; update: (patch: Partial<PlayGameSettings>) => void }) {
  const pieces = puzzlePieceCount(settings);
  const imageUrl = mediaUrl(settings.puzzleImageUrl ?? settings.startImageUrl ?? settings.logoUrl);
  const aspect = useImageAspect(imageUrl);
  const grid = aspect ? puzzleGridFor(pieces, aspect) : null;

  return (
    <section className="space-y-3 rounded-2xl border bg-card p-4 shadow-sm">
      <Label className="text-base font-semibold">Imagem do quebra-cabeça</Label>
      <p className="text-xs text-muted-foreground">Qualquer foto vira quebra-cabeça. Sem imagem, usa a da tela inicial ou o logo.</p>
      <MediaField label="Imagem" value={settings.puzzleImageUrl} onChange={(puzzleImageUrl) => update({ puzzleImageUrl })} />
      <div className="space-y-1">
        <Label className="text-xs">Quantidade de peças</Label>
        <Select value={String(pieces)} onValueChange={(value) => update({ puzzlePieces: Number(value) as PlayGameSettings["puzzlePieces"], puzzleGrid: undefined })}>
          <SelectTrigger className="w-full sm:w-60">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {PUZZLE_PIECE_OPTIONS.map((option) => (
              <SelectItem key={option} value={String(option)}>
                {option} peças
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {grid ? (
          <p className="text-xs text-muted-foreground">
            Com esta foto: ≈ {grid.cols * grid.rows} peças · {grid.cols} × {grid.rows}
          </p>
        ) : null}
        {pieces > PUZZLE_TOTEM_MAX_PIECES ? (
          <p className="text-xs text-amber-600">No totem o jogo usa {PUZZLE_TOTEM_MAX_PIECES} peças. As {pieces} valem no link online e no computador.</p>
        ) : null}
      </div>
      <label className="flex items-center gap-2 text-sm">
        <Switch checked={settings.puzzleRotation} onCheckedChange={(puzzleRotation) => update({ puzzleRotation })} />
        Peças giradas (o jogador gira de 90 em 90 graus)
      </label>
      <label className="flex items-center gap-2 text-sm">
        <Switch checked={settings.puzzleReveal} onCheckedChange={(puzzleReveal) => update({ puzzleReveal })} />
        Botão Revelar (mostra a foto clarinha por baixo)
      </label>
      <div className="space-y-1">
        <Label className="text-xs">Tempo máximo no totem (minutos, opcional)</Label>
        <Input
          type="number"
          min={1}
          max={240}
          placeholder="Sem limite"
          className="w-full sm:w-60"
          value={settings.puzzleTimeLimitMinutes ?? ""}
          onChange={(event) => {
            const minutes = Number(event.target.value);
            update({ puzzleTimeLimitMinutes: event.target.value === "" || !minutes ? null : Math.min(240, Math.max(1, Math.round(minutes))) });
          }}
        />
        <p className="text-xs text-muted-foreground">Acabou o tempo, o progresso fica salvo e o totem volta ao início.</p>
      </div>
    </section>
  );
}
