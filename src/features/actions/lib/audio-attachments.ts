import { z } from "zod";

// Type alias (não interface) para caber no `Json` do Prisma.
export type ActionAttachment = {
  name: string;
  url: string;
  type?: string;
  size?: number;
  /** Só em áudio: duração e data da gravação (spec 0194). */
  durationSeconds?: number;
  recordedAt?: number;
};

const AUDIO_EXTENSIONS = new Set(["mp3", "wav", "ogg", "oga", "opus", "m4a", "aac", "amr"]);

/** Acima disso o ÓRBITA não transcreve: o áudio vai para a IA de fora (spec 0194, RF-4). */
export const LONG_AUDIO_SECONDS = 10 * 60;
export const TRANSCRIBABLE_AUDIO_MAX_BYTES = 20 * 1024 * 1024;

/** Sem duração conhecida, só o tamanho diz: 10 min na taxa do nosso gravador dão ~2 MB. */
const UNKNOWN_DURATION_MAX_BYTES = 2 * 1024 * 1024;

export function isLongAudio({ durationSeconds, size = 0 }: Pick<ActionAttachment, "durationSeconds" | "size">): boolean {
  if (size > TRANSCRIBABLE_AUDIO_MAX_BYTES) return true;
  return durationSeconds === undefined ? size > UNKNOWN_DURATION_MAX_BYTES : durationSeconds > LONG_AUDIO_SECONDS;
}

/** 75 → "01:15"; 3725 → "1:02:05". */
export function formatClock(totalSeconds: number): string {
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = Math.floor(totalSeconds % 60);
  const twoDigits = (value: number) => String(value).padStart(2, "0");
  return hours > 0 ? `${hours}:${twoDigits(minutes)}:${twoDigits(seconds)}` : `${twoDigits(minutes)}:${twoDigits(seconds)}`;
}

export const MAX_ACTION_ATTACHMENTS_ON_CREATE = 10;

export function isAudioAttachment(attachment: Partial<ActionAttachment>): boolean {
  if (attachment.type?.startsWith("audio/")) return true;
  const extension = attachment.name?.split(".").pop()?.toLowerCase() ?? "";
  return AUDIO_EXTENSIONS.has(extension);
}

/** `Action.attachments` (Json) sem os áudios: gravação de reunião é só da equipe. */
export function withoutAudioAttachments<Attachments>(attachments: Attachments): Attachments {
  if (!Array.isArray(attachments)) return attachments;
  return attachments.filter((item: unknown) => !(item && typeof item === "object" && isAudioAttachment(item))) as Attachments;
}

export function audioFileExtension(mimeType: string): string {
  if (mimeType.includes("mp4")) return "m4a";
  if (mimeType.includes("ogg")) return "ogg";
  return "webm";
}

// A url vai para `<audio src>` e `window.open`: só key do storage ou https.
const isSafeAttachmentUrl = (url: string) => url.startsWith("https://") || !/^[a-z][a-z0-9+.-]*:/i.test(url);

export const actionAttachmentInputSchema = z.object({
  name: z.string().trim().min(1).max(200),
  url: z.string().trim().min(1).max(1000).refine(isSafeAttachmentUrl, "Endereço de anexo inválido"),
  type: z.string().max(100).optional(),
  size: z.number().int().nonnegative().optional(),
  durationSeconds: z.number().nonnegative().max(6 * 60 * 60).optional(),
  recordedAt: z.number().int().positive().optional(),
});
