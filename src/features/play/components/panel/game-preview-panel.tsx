"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  Maximize2Icon,
  Minimize2Icon,
  MonitorIcon,
  RotateCcwIcon,
  SmartphoneIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import type {
  PlayGameSettings,
  PlayGameTypeValue,
} from "../../lib/play-settings";
import type { PlayPrizeView, PlayResult } from "../../lib/play-types";
import { GameStage } from "../game-stage";
import { GameRenderer } from "../games/game-renderer";
import { PUZZLE_TOTEM_MAX_PIECES } from "../../lib/puzzle-cut";

// Prévia ao vivo ao lado da configuração: em pé, o jogo aparece na tela de um totem de verdade
// (foto de frente, tela 9:16); deitado, numa TV com a mesma borda.

// Fotos de frente do totem (em pé) e da TV (deitado), com a mesma borda; a tela fica onde está o recorte, em % da imagem.
const DEVICES = {
  portrait: {
    src: "/play/totem/totem-frente.png",
    alt: "Totem",
    width: 386,
    height: 900,
    screen: { left: 10.4, top: 2.57, width: 78.19, height: 59.63 },
    maxHeight: "min(72vh, 640px)",
    expandedMaxHeight: "calc(100dvh - 16rem)",
  },
  landscape: {
    src: "/play/totem/tv-frente.png",
    alt: "TV",
    width: 900,
    height: 567,
    screen: { left: 1.86, top: 3.05, width: 96.22, height: 82.15 },
    maxHeight: "min(60vh, 420px)",
    expandedMaxHeight: "calc(100dvh - 11rem)",
  },
} as const;
// A tela é desenhada neste tamanho e reduzida junto, para ficar igual ao aparelho.
const SCREEN_SIZE = {
  portrait: { width: 540, height: 960 },
  landscape: { width: 1280, height: 689 },
} as const;

type Orientation = "portrait" | "landscape";

export function GamePreviewPanel({
  type,
  settings,
  prizes,
  isDirty,
  isSaving,
  onSave,
}: {
  type: PlayGameTypeValue;
  settings: PlayGameSettings;
  prizes: PlayPrizeView[];
  isDirty: boolean;
  isSaving: boolean;
  onSave: () => void;
}) {
  const [orientation, setOrientation] = useState<Orientation>("portrait");
  const [previewKey, setPreviewKey] = useState(0);

  // A prévia sorteia localmente, sem gastar estoque.
  const simulatePlay = async (): Promise<PlayResult | null> => {
    if (prizes.length === 0) return null;
    return { prize: prizes[Math.floor(Math.random() * prizes.length)] };
  };

  // Foto Totem: trocar o formato do jogo recomeça a prévia nele.
  // Caça-palavras: a grade é montada uma vez; trocar o nível ou as palavras monta de novo, sem "Reiniciar a prévia".
  const rendererKey = type === "WORD_SEARCH" ? `${previewKey}-${settings.wordSearchLevel}-${settings.wordSearchWords.join("|")}` : type === "PHOTO" ? `${previewKey}-${settings.photo.frameOrientation}` : String(previewKey);

  const screen = (
    <GameStage settings={settings} className="size-full">
      <div className="flex w-full flex-1 flex-col items-center justify-center gap-6 px-6 pb-8 text-center">
        <p className="text-3xl font-extrabold">{settings.texts.title}</p>
        <GameRenderer
          key={rendererKey}
          type={type}
          prizes={prizes}
          settings={settings}
          onPlay={simulatePlay}
          onFinished={() => undefined}
          maxPuzzlePieces={orientation === "portrait" ? PUZZLE_TOTEM_MAX_PIECES : undefined}
        />
      </div>
    </GameStage>
  );

  return (
    <div className="@container/preview space-y-3 rounded-3xl border bg-card p-3 shadow-sm @sm/preview:p-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex shrink-0 items-center gap-1 rounded-full bg-muted p-1">
          <Button
            type="button"
            size="sm"
            variant={orientation === "portrait" ? "default" : "ghost"}
            className="rounded-full"
            onClick={() => setOrientation("portrait")}
          >
            <SmartphoneIcon className="size-4" /> <span className="hidden @[22rem]/preview:inline">Em pé</span>
          </Button>
          <Button
            type="button"
            size="sm"
            variant={orientation === "landscape" ? "default" : "ghost"}
            className="rounded-full"
            onClick={() => setOrientation("landscape")}
          >
            <MonitorIcon className="size-4" /> <span className="hidden @[22rem]/preview:inline">Deitado</span>
          </Button>
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className="size-8 rounded-full"
            onClick={() => setPreviewKey((key) => key + 1)}
            aria-label="Reiniciar a prévia"
          >
            <RotateCcwIcon className="size-4" />
          </Button>
        </div>
        <div className="flex items-center gap-2">
          {isDirty ? (
            <span className="hidden text-xs text-muted-foreground @md/preview:inline">
              Alterações não salvas
            </span>
          ) : null}
          <Button onClick={onSave} disabled={!isDirty || isSaving} className="relative shrink-0">
            Salvar visual
            {isDirty ? <span className="absolute -right-0.5 -top-0.5 size-2.5 rounded-full bg-amber-400 @md/preview:hidden" aria-label="Alterações não salvas" /> : null}
          </Button>
        </div>
      </div>

      <DeviceFront orientation={orientation}>{screen}</DeviceFront>

      <p className="text-center text-xs text-muted-foreground">
        Na prévia o sorteio é simulado e não gasta estoque.
      </p>
    </div>
  );
}

function useScaleToWidth(baseWidth: number) {
  const ref = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.4);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) =>
      setScale(entry.contentRect.width / baseWidth),
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [baseWidth]);
  return { ref, scale };
}

function ScaledScreen({
  orientation,
  children,
}: {
  orientation: Orientation;
  children: ReactNode;
}) {
  const size = SCREEN_SIZE[orientation];
  const { ref, scale } = useScaleToWidth(size.width);
  return (
    <div ref={ref} className="absolute inset-0 overflow-hidden">
      <div
        className="absolute left-0 top-0 origin-top-left"
        style={{
          width: size.width,
          height: size.height,
          transform: `scale(${scale})`,
        }}
      >
        {children}
      </div>
    </div>
  );
}

function DeviceFront({
  orientation,
  children,
}: {
  orientation: Orientation;
  children: ReactNode;
}) {
  const device = DEVICES[orientation];
  const [isExpandedState, setIsExpanded] = useState(false);
  // Ampliar só vale para o totem em pé.
  const isExpanded = isExpandedState && orientation === "portrait";
  return (
    <div className="relative flex justify-center rounded-2xl bg-gradient-to-b from-muted/40 to-transparent px-2 py-4">
      {orientation === "portrait" ? (
        <Button
          type="button"
          size="icon"
          variant="ghost"
          className="absolute right-2 top-2 z-10 size-8 rounded-full"
          onClick={() => setIsExpanded((value) => !value)}
          aria-label={isExpanded ? "Diminuir o totem" : "Ampliar o totem"}
          title={isExpanded ? "Diminuir o totem" : "Ampliar o totem"}
        >
          {isExpanded ? (
            <Minimize2Icon className="size-4" />
          ) : (
            <Maximize2Icon className="size-4" />
          )}
        </Button>
      ) : null}
      {(() => {
        // Ampliado: o aparelho cresce até a tela dele ter a altura toda da prévia; o que sobra embaixo fica escondido.
        const deviceHeight = isExpanded
          ? `calc(${device.expandedMaxHeight} * ${100 / device.screen.height})`
          : device.maxHeight;
        const frame = (
          <div
            className="relative w-full shrink-0"
            style={
              isExpanded
                ? {
                    aspectRatio: `${device.width} / ${device.height}`,
                    height: deviceHeight,
                    width: "auto",
                  }
                : {
                    aspectRatio: `${device.width} / ${device.height}`,
                    maxHeight: deviceHeight,
                    maxWidth: `calc(${deviceHeight} * ${device.width / device.height})`,
                  }
            }
          >
            <div
              className="absolute overflow-hidden"
              style={{
                left: `${device.screen.left}%`,
                top: `${device.screen.top}%`,
                width: `${device.screen.width}%`,
                height: `${device.screen.height}%`,
              }}
            >
              <ScaledScreen orientation={orientation}>{children}</ScaledScreen>
            </div>
            <img
              src={device.src}
              alt={device.alt}
              className="pointer-events-none absolute inset-0 size-full select-none object-contain"
              draggable={false}
            />
          </div>
        );
        return isExpanded ? (
          <div
            className="flex w-full justify-center overflow-hidden"
            style={{
              height: `calc(${device.expandedMaxHeight} * ${(device.screen.top * 2 + device.screen.height) / device.screen.height})`,
            }}
          >
            {frame}
          </div>
        ) : (
          frame
        );
      })()}
    </div>
  );
}
