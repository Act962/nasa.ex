"use client";

import { useState } from "react";
import { ArrowDownIcon, ArrowUpIcon, PlusIcon, SparklesIcon, Trash2Icon } from "lucide-react";
import { OrbitaFramesGallery } from "./orbita-frames-gallery";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PLAY_PHOTO_MAX_FRAMES, type PlayPhotoFrame } from "../../lib/play-settings";
import { MediaField } from "./media-field";

// Lista de molduras do Foto Totem (spec 0213, RF-1): até 8, a primeira é a padrão. O totem mostra as do formato da foto.

export function PhotoFramesField({ frames, orientation, onChange }: { frames: PlayPhotoFrame[]; orientation: "portrait" | "landscape"; onChange: (frames: PlayPhotoFrame[]) => void }) {
  const updateFrame = (index: number, patch: Partial<PlayPhotoFrame>) => onChange(frames.map((frame, position) => (position === index ? { ...frame, ...patch } : frame)));
  const moveFrame = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= frames.length) return;
    const next = [...frames];
    [next[index], next[target]] = [next[target], next[index]];
    onChange(next);
  };
  const addFrame = () => onChange([...frames, { id: `frame-${Date.now().toString(36)}`, name: `Moldura ${frames.length + 1}`, url: "", orientation }]);
  const [isGalleryOpen, setIsGalleryOpen] = useState(false);
  const otherFormat = frames.filter((frame) => frame.orientation !== orientation).length;

  return (
    <div className="space-y-3">
      {frames.length === 0 ? <p className="rounded-xl border border-dashed p-3 text-center text-sm text-muted-foreground">Nenhuma moldura. A foto sai só com o logo.</p> : null}
      {frames.map((frame, index) => (
        <div key={frame.id} className="space-y-2 rounded-xl border p-3">
          <Input value={frame.name} maxLength={40} onChange={(event) => updateFrame(index, { name: event.target.value })} className="h-9 rounded-[12px]" aria-label="Nome da moldura" />
          <div className="flex flex-wrap items-center gap-2">
            <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">{frame.orientation === "portrait" ? "Em pé" : "Deitada"}</span>
            {index === 0 ? <span className="shrink-0 rounded-full bg-primary/15 px-2 py-0.5 text-xs font-semibold text-primary">Padrão</span> : null}
            <span className="flex-1" />
            <Button type="button" variant="ghost" size="icon" className="size-8 shrink-0" disabled={index === 0} onClick={() => moveFrame(index, -1)} aria-label="Subir">
              <ArrowUpIcon className="size-4" />
            </Button>
            <Button type="button" variant="ghost" size="icon" className="size-8 shrink-0" disabled={index === frames.length - 1} onClick={() => moveFrame(index, 1)} aria-label="Descer">
              <ArrowDownIcon className="size-4" />
            </Button>
            <Button type="button" variant="ghost" size="icon" className="size-8 shrink-0 hover:text-destructive" onClick={() => onChange(frames.filter((_frame, position) => position !== index))} aria-label="Remover moldura">
              <Trash2Icon className="size-4" />
            </Button>
          </div>
          <MediaField label="Imagem PNG" value={frame.url || null} onChange={(url) => updateFrame(index, { url: url ?? "" })} />
        </div>
      ))}
      {otherFormat > 0 ? <p className="text-xs text-muted-foreground">{otherFormat} moldura(s) de outro formato não aparecem no totem enquanto a foto for {orientation === "portrait" ? "em pé" : "deitada"}.</p> : null}
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" size="sm" onClick={addFrame} disabled={frames.length >= PLAY_PHOTO_MAX_FRAMES}>
          <PlusIcon className="size-4" /> Adicionar moldura
        </Button>
        <Button type="button" variant="outline" size="sm" onClick={() => setIsGalleryOpen(true)}>
          <SparklesIcon className="size-4" /> Molduras prontas da Órbita
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">&quot;Adicionar moldura&quot; é para a arte do cliente (PNG com o meio transparente). As prontas da Órbita já vêm com a marca Órbita Play.</p>
      <OrbitaFramesGallery isOpen={isGalleryOpen} onOpenChange={setIsGalleryOpen} frames={frames} orientation={orientation} onChange={onChange} />
    </div>
  );
}
