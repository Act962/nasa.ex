// useConstructUrl é uma função comum (não usa estado do React), apesar do nome.
import { useConstructUrl as constructStorageUrl } from "@/hooks/use-construct-url";

/** Chave do armazenamento ou link completo → link que a tela consegue abrir. */
export function mediaUrl(reference: string | null | undefined): string | null {
  if (!reference) return null;
  return constructStorageUrl(reference) || null;
}
