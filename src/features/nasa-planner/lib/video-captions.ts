// Legenda do vídeo do post (spec 0177, D-1): trechos com tempo, guardados em
// `NasaPlannerPost.videoTranscriptionData`. Usado pela tela, pela procedure e pelo MCP.

import { z } from "zod";

export const MAX_CAPTION_SEGMENTS = 2000;

export const captionSegmentSchema = z.object({
  start: z.number().min(0),
  end: z.number().min(0),
  text: z.string().max(1000),
});

export const videoCaptionsSchema = z.object({
  version: z.literal(1),
  segments: z.array(captionSegmentSchema).max(MAX_CAPTION_SEGMENTS),
});

export type CaptionSegment = z.infer<typeof captionSegmentSchema>;
export type VideoCaptions = z.infer<typeof videoCaptionsSchema>;

/** Lê o campo tolerando vazio ou formato antigo: devolve `[]` em vez de erro (CB-9). */
export function readCaptionSegments(raw: unknown): CaptionSegment[] {
  const parsed = videoCaptionsSchema.safeParse(raw);
  return parsed.success ? parsed.data.segments : [];
}

export function buildVideoCaptions(segments: CaptionSegment[]): VideoCaptions {
  return {
    version: 1,
    segments: segments.map((segment) => ({
      start: Math.max(0, segment.start),
      end: Math.max(segment.start, segment.end),
      text: segment.text.trim(),
    })),
  };
}

function toSrtTimestamp(totalSeconds: number): string {
  const totalMilliseconds = Math.round(totalSeconds * 1000);
  const hours = Math.floor(totalMilliseconds / 3_600_000);
  const minutes = Math.floor((totalMilliseconds % 3_600_000) / 60_000);
  const seconds = Math.floor((totalMilliseconds % 60_000) / 1000);
  const milliseconds = totalMilliseconds % 1000;
  const pad = (value: number, size = 2) => String(value).padStart(size, "0");
  return `${pad(hours)}:${pad(minutes)}:${pad(seconds)},${pad(milliseconds, 3)}`;
}

export function captionsToSrt(segments: CaptionSegment[]): string {
  return segments
    .filter((segment) => segment.text.trim())
    .map((segment, index) => `${index + 1}\n${toSrtTimestamp(segment.start)} --> ${toSrtTimestamp(segment.end)}\n${segment.text.trim()}\n`)
    .join("\n");
}

export function formatCaptionTime(totalSeconds: number): string {
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = Math.floor(totalSeconds % 60);
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}
