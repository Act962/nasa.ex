import "server-only";
import { auth } from "@/lib/auth";

// Limite de tamanho dos envios ao storage. Áudio (gravação de reunião, spec 0194)
// pode ir até 100 MB, mas só com login: as rotas de upload são públicas.

const MEGABYTE = 1024 * 1024;
export const DEFAULT_UPLOAD_MAX_BYTES = 20 * MEGABYTE;
export const AUDIO_UPLOAD_MAX_BYTES = 100 * MEGABYTE;

export async function resolveUploadMaxBytes(
  contentType: string,
  requestHeaders: Headers,
): Promise<number> {
  if (!contentType.startsWith("audio/")) return DEFAULT_UPLOAD_MAX_BYTES;
  const session = await auth.api
    .getSession({ headers: requestHeaders })
    .catch(() => null);
  return session ? AUDIO_UPLOAD_MAX_BYTES : DEFAULT_UPLOAD_MAX_BYTES;
}

export const uploadTooLargeMessage = (maxBytes: number) =>
  `Tamanho do arquivo não permitido. O limite máximo é de ${Math.round(maxBytes / MEGABYTE)}MB.`;
