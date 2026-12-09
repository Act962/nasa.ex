"use client";

import { useState } from "react";
import { CaptionsIcon, DownloadIcon, SaveIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { OrbitaSpinner } from "@/components/orbita-spinner";
import {
  useTranscribeVideo,
  useUpdateVideoCaptions,
} from "../../hooks/use-nasa-planner";
import {
  captionsToSrt,
  formatCaptionTime,
  readCaptionSegments,
  type CaptionSegment,
} from "../../lib/video-captions";

// Legenda automática editável do vídeo do post (spec 0177, Fase 2).

interface VideoCaptionsEditorProps {
  postId: string;
  /** `videoTranscriptionData` do post, como veio do servidor. */
  savedCaptions: unknown;
}

export function VideoCaptionsEditor({
  postId,
  savedCaptions,
}: VideoCaptionsEditorProps) {
  const transcribeVideo = useTranscribeVideo();
  const updateCaptions = useUpdateVideoCaptions();
  const serverSegments = readCaptionSegments(savedCaptions);
  const serverSnapshot = JSON.stringify(serverSegments);

  // Edição local reinicia quando o servidor devolve outra legenda (gerou de novo, trocou o vídeo).
  const [editing, setEditing] = useState({
    snapshot: serverSnapshot,
    segments: serverSegments,
  });
  const segments =
    editing.snapshot === serverSnapshot ? editing.segments : serverSegments;
  const hasChanges =
    editing.snapshot === serverSnapshot &&
    JSON.stringify(editing.segments) !== serverSnapshot;

  const updateSegmentText = (index: number, text: string) =>
    setEditing({
      snapshot: serverSnapshot,
      segments: segments.map((segment, segmentIndex) =>
        segmentIndex === index ? { ...segment, text } : segment,
      ),
    });

  const handleGenerate = () =>
    transcribeVideo.mutate(
      { postId },
      {
        onSuccess: (result) =>
          toast.success(
            result.segments.length
              ? "Legenda gerada. Corrija o que precisar."
              : "Não achamos fala no vídeo.",
          ),
      },
    );

  const handleSave = () =>
    updateCaptions.mutate(
      { postId, segments },
      {
        onSuccess: () => toast.success("Legenda salva."),
        onError: (error) =>
          toast.error(error.message || "Não deu para salvar a legenda."),
      },
    );

  const handleDownload = (segmentsToDownload: CaptionSegment[]) => {
    const blob = new Blob([captionsToSrt(segmentsToDownload)], {
      type: "application/x-subrip",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "legenda.srt";
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <Label className="flex items-center gap-1 text-xs text-muted-foreground">
          <CaptionsIcon className="size-3" /> Legenda do vídeo
        </Label>
        <Button
          size="sm"
          variant="outline"
          className="h-7 gap-1.5 text-xs"
          onClick={handleGenerate}
          disabled={transcribeVideo.isPending}
        >
          {transcribeVideo.isPending ? (
            <OrbitaSpinner className="size-3" />
          ) : (
            <CaptionsIcon className="size-3" />
          )}
          {transcribeVideo.isPending
            ? "Gerando..."
            : segments.length
              ? "Gerar de novo"
              : "Gerar legenda"}
        </Button>
      </div>

      {segments.length > 0 && (
        <>
          <ol className="max-h-72 space-y-1.5 overflow-y-auto pr-1">
            {segments.map((segment, index) => (
              <li
                key={`${segment.start}-${index}`}
                className="flex items-center gap-2"
              >
                <span className="w-20 shrink-0 text-[11px] tabular-nums text-muted-foreground">
                  {formatCaptionTime(segment.start)}–
                  {formatCaptionTime(segment.end)}
                </span>
                <Input
                  value={segment.text}
                  onChange={(event) =>
                    updateSegmentText(index, event.target.value)
                  }
                  className="h-8 text-xs"
                  aria-label={`Trecho ${index + 1} da legenda`}
                />
              </li>
            ))}
          </ol>
          <div className="flex justify-end gap-2">
            <Button
              size="sm"
              variant="ghost"
              className="h-7 gap-1.5 text-xs"
              onClick={() => handleDownload(segments)}
            >
              <DownloadIcon className="size-3" /> Baixar .srt
            </Button>
            <Button
              size="sm"
              className="h-7 gap-1.5 text-xs"
              onClick={handleSave}
              disabled={!hasChanges || updateCaptions.isPending}
            >
              {updateCaptions.isPending ? (
                <OrbitaSpinner className="size-3" />
              ) : (
                <SaveIcon className="size-3" />
              )}
              Salvar legenda
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
