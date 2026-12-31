"use client";

import { useState, type CSSProperties } from "react";
import { DownloadIcon } from "lucide-react";

// "Salvar no celular" com um toque (spec 0216, RF-12): no iPhone abre a janela do sistema com "Salvar imagem";
// onde não há compartilhar arquivo, baixa direto.

type SavePhotoButtonProps = { roundId: string; className?: string; style?: CSSProperties; label?: string };

export function roundIdFromPhotoLink(photoLink: string): string | null {
  return photoLink.match(/\/foto\/([a-z0-9]+)/i)?.[1] ?? null;
}

export function SavePhotoButton({ roundId, className, style, label = "Salvar no celular" }: SavePhotoButtonProps) {
  const [state, setState] = useState<"idle" | "loading" | "failed">("idle");

  const save = async () => {
    setState("loading");
    try {
      const response = await fetch(`/api/play/photos/${roundId}/file`);
      if (!response.ok) throw new Error("foto indisponível");
      const blob = await response.blob();
      const file = new File([blob], `minha-foto-${roundId.slice(-6)}.jpg`, { type: "image/jpeg" });
      if (typeof navigator.canShare === "function" && navigator.canShare({ files: [file] })) {
        try {
          await navigator.share({ files: [file] });
        } catch (shareError) {
          // Fechar a janela sem escolher não é erro.
          if (shareError instanceof DOMException && shareError.name === "AbortError") {
            setState("idle");
            return;
          }
          throw shareError;
        }
      } else {
        const objectUrl = URL.createObjectURL(blob);
        const anchor = document.createElement("a");
        anchor.href = objectUrl;
        anchor.download = file.name;
        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
        window.setTimeout(() => URL.revokeObjectURL(objectUrl), 10_000);
      }
      setState("idle");
    } catch {
      setState("failed");
    }
  };

  return (
    <div className="flex flex-col items-center gap-2">
      <button type="button" onClick={() => void save()} disabled={state === "loading"} className={className} style={style}>
        <span className="inline-flex items-center gap-2">
          <DownloadIcon className="size-5" />
          {state === "loading" ? "Preparando…" : label}
        </span>
      </button>
      {state === "failed" ? <p className="max-w-xs text-sm opacity-80">Não deu para salvar. Toque e segure a foto para salvar.</p> : null}
    </div>
  );
}
