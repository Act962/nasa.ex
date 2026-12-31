import type { PlayPhotoTransition } from "./play-settings";

// Animação de entrada de cada foto no slide e no telão do Foto Totem.

export const PHOTO_TRANSITION_OPTIONS: { id: PlayPhotoTransition; label: string }[] = [
  { id: "fade", label: "Aparecer suave" },
  { id: "zoom", label: "Aproximar" },
  { id: "slide", label: "Deslizar para o lado" },
  { id: "rise", label: "Subir" },
  { id: "none", label: "Sem animação" },
];

const TRANSITION_CLASSES: Record<PlayPhotoTransition, string> = {
  fade: "animate-in fade-in duration-1000",
  zoom: "animate-in fade-in zoom-in-75 duration-700",
  slide: "animate-in fade-in slide-in-from-right-40 duration-700",
  rise: "animate-in fade-in slide-in-from-bottom-24 duration-700",
  none: "",
};

export function photoTransitionClass(transition: PlayPhotoTransition): string {
  return TRANSITION_CLASSES[transition];
}
