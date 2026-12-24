"use client";

import { CopyIcon, DownloadIcon, XIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useConstructUrl } from "@/hooks/use-construct-url";
import { handleDownload } from "@/utils/handle-files";
import {
  formatClock,
  isLongAudio,
  type ActionAttachment,
} from "../../lib/audio-attachments";

interface Props {
  audios: ActionAttachment[];
  onRemove: (url: string) => void;
  disabled?: boolean;
  /** Monta o pedido para o ChatGPT/Claude; sem ele, o botão "Copiar pedido" não aparece. */
  buildAiPrompt?: (audio: ActionAttachment) => string;
}

export function ActionAudioNotes({
  audios,
  onRemove,
  disabled,
  buildAiPrompt,
}: Props) {
  if (audios.length === 0) return null;
  return (
    <div className="space-y-2">
      {audios.map((audio) => (
        <AudioPlayerRow
          key={audio.url}
          audio={audio}
          onRemove={onRemove}
          disabled={disabled}
          buildAiPrompt={buildAiPrompt}
        />
      ))}
    </div>
  );
}

function AudioPlayerRow({
  audio,
  onRemove,
  disabled,
  buildAiPrompt,
}: {
  audio: ActionAttachment;
  onRemove: (url: string) => void;
  disabled?: boolean;
  buildAiPrompt?: (audio: ActionAttachment) => string;
}) {
  const audioSrc = useConstructUrl(audio.url);
  const canCopyAiPrompt = !!buildAiPrompt && isLongAudio(audio);

  const copyAiPrompt = async () => {
    if (!buildAiPrompt) return;
    try {
      await navigator.clipboard.writeText(buildAiPrompt(audio));
      toast.success(
        "Pedido copiado. Cole no ChatGPT ou no Claude junto com o áudio baixado.",
      );
    } catch {
      toast.error("Não consegui copiar. Tente de novo.");
    }
  };

  return (
    <div className="rounded-lg border bg-muted/30 p-2">
      <div className="flex items-center gap-2">
        <audio
          controls
          preload="metadata"
          src={audioSrc}
          className="h-10 min-w-0 flex-1"
        />
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="size-9 shrink-0 text-muted-foreground"
          onClick={() => handleDownload(audioSrc, audio.name)}
          title="Baixar áudio"
          aria-label="Baixar áudio"
        >
          <DownloadIcon className="size-4" />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="size-9 shrink-0 text-muted-foreground hover:text-destructive"
          onClick={() => onRemove(audio.url)}
          disabled={disabled}
          title="Remover áudio"
        >
          <XIcon className="size-4" />
        </Button>
      </div>
      {canCopyAiPrompt && (
        <div className="flex flex-wrap items-center gap-2 px-1 pt-1.5 text-xs text-muted-foreground">
          <span className="flex-1">
            Reunião
            {audio.durationSeconds
              ? ` de ${formatClock(audio.durationSeconds)}`
              : ""}
            : baixe o áudio e envie para o ChatGPT ou o Claude.
          </span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-7 gap-1.5"
            onClick={copyAiPrompt}
          >
            <CopyIcon className="size-3.5" />
            Copiar pedido para a IA
          </Button>
        </div>
      )}
    </div>
  );
}
