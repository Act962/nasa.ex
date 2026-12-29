"use client";

import { useRef, useState } from "react";
import { toast } from "sonner";
import { ImageIcon, Loader2Icon, XIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { uploadFileToStorage } from "@/lib/upload-to-storage";
import { mediaUrl } from "../../lib/media-url";

// Envio de imagem ou vídeo pelo armazenamento que o Órbita já usa (spec 0204, RF-3a).

const MAX_VIDEO_BYTES = 15 * 1024 * 1024;

export function MediaField({ value, onChange, kind = "image", label }: { value: string | null; onChange: (value: string | null) => void; kind?: "image" | "video"; label: string }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [isUploading, setIsUploading] = useState(false);
  const preview = mediaUrl(value);

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    if (kind === "video" && file.size > MAX_VIDEO_BYTES) {
      toast.error("O vídeo precisa ter até 15 MB, para carregar rápido no totem.");
      return;
    }
    setIsUploading(true);
    try {
      const key = await uploadFileToStorage(file, { isImage: kind === "image" });
      onChange(key);
    } catch {
      toast.error("Não foi possível enviar o arquivo. Tente de novo.");
    } finally {
      setIsUploading(false);
    }
  };

  return (
    <div className="flex items-center gap-3">
      <div className="flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-lg border bg-muted">
        {preview && kind === "image" ? <img src={preview} alt="" className="size-full object-contain" /> : null}
        {preview && kind === "video" ? <video src={preview} muted className="size-full object-cover" /> : null}
        {!preview ? <ImageIcon className="size-5 text-muted-foreground" /> : null}
      </div>
      <Button type="button" variant="outline" size="sm" onClick={() => inputRef.current?.click()} disabled={isUploading}>
        {isUploading ? <Loader2Icon className="size-4 animate-spin" /> : null}
        {value ? `Trocar ${label.toLowerCase()}` : `Enviar ${label.toLowerCase()}`}
      </Button>
      {value ? (
        <Button type="button" variant="ghost" size="icon" onClick={() => onChange(null)} aria-label={`Tirar ${label.toLowerCase()}`}>
          <XIcon className="size-4" />
        </Button>
      ) : null}
      <input ref={inputRef} type="file" accept={kind === "image" ? "image/*" : "video/mp4,video/webm"} className="hidden" onChange={(event) => handleFile(event.target.files?.[0])} />
    </div>
  );
}
