"use client";

import { CheckIcon, PlusIcon } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ORBITA_PLAY_FRAMES } from "../../lib/orbita-frames";
import { PLAY_PHOTO_MAX_FRAMES, type PlayPhotoFrame } from "../../lib/play-settings";

// Galeria das molduras prontas da Órbita (spec 0213, 3.4): toque numa capa para pôr ou tirar do jogo.

export function OrbitaFramesGallery({
  isOpen,
  onOpenChange,
  frames,
  orientation,
  onChange,
}: {
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  frames: PlayPhotoFrame[];
  orientation: "portrait" | "landscape";
  onChange: (frames: PlayPhotoFrame[]) => void;
}) {
  const addedIds = new Set(frames.map((frame) => frame.id));
  const isFull = frames.length >= PLAY_PHOTO_MAX_FRAMES;
  const catalog = ORBITA_PLAY_FRAMES.filter((frame) => frame.orientation === orientation);
  const toggle = (frame: PlayPhotoFrame) => {
    if (addedIds.has(frame.id)) return onChange(frames.filter((item) => item.id !== frame.id));
    if (!isFull) onChange([...frames, frame]);
  };

  return (
    <Dialog open={isOpen} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Molduras da Órbita</DialogTitle>
          <DialogDescription>
            Toque para pôr ou tirar do jogo. {frames.length} de {PLAY_PHOTO_MAX_FRAMES} molduras{isFull ? " — tire uma para pôr outra." : "."}
          </DialogDescription>
        </DialogHeader>
        {catalog.length === 0 ? <p className="text-sm text-muted-foreground">Ainda não há molduras prontas neste formato.</p> : null}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
          {catalog.map((frame) => {
            const isAdded = addedIds.has(frame.id);
            return (
              <button
                key={frame.id}
                type="button"
                onClick={() => toggle(frame)}
                disabled={!isAdded && isFull}
                className={`group relative overflow-hidden rounded-[12px] border-2 bg-gradient-to-b from-slate-500 to-amber-200/70 text-left transition disabled:opacity-40 ${isAdded ? "border-primary" : "border-transparent hover:border-muted-foreground/40"}`}
                style={{ aspectRatio: orientation === "portrait" ? "9 / 16" : "16 / 9" }}
                aria-pressed={isAdded}
                aria-label={`Moldura ${frame.name}`}
              >
                <img src={frame.url} alt="" className="absolute inset-0 size-full" loading="lazy" />
                <span className="absolute inset-x-0 bottom-0 bg-black/60 px-2 py-1 text-xs font-semibold text-white">{frame.name}</span>
                <span className={`absolute right-2 top-2 grid size-7 place-items-center rounded-full ${isAdded ? "bg-primary text-primary-foreground" : "bg-black/50 text-white"}`}>
                  {isAdded ? <CheckIcon className="size-4" /> : <PlusIcon className="size-4" />}
                </span>
              </button>
            );
          })}
        </div>
      </DialogContent>
    </Dialog>
  );
}
