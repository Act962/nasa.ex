import type { PlayPhotoFrame } from "./play-settings";

// Molduras prontas "Órbita Play" (spec 0213, 3.4): overlay transparente com o logo Órbita Play e orbitatec.com.br.
// A galeria do painel ("Molduras prontas da Órbita") lista estas para o admin pôr no jogo uma a uma.

const portrait = (key: string, name: string): PlayPhotoFrame => ({ id: `orbita-${key}-portrait`, name, url: `/play/frames/orbita-${key}-vertical.png`, orientation: "portrait" });
const landscape = (key: string, name: string): PlayPhotoFrame => ({ id: `orbita-${key}-landscape`, name, url: `/play/frames/orbita-${key}-horizontal.png`, orientation: "landscape" });

const THEMES: Array<[key: string, name: string]> = [
  ["2027-festa", "2027 Festa"],
  ["feliz-2027-branca", "Feliz 2027 (branca)"],
  ["aniversario", "Aniversário"],
  ["casamento", "Casamento"],
  ["neon", "Balada neon"],
  ["carnaval", "Carnaval"],
  ["sao-joao", "São João"],
  ["corporativo", "Corporativo"],
  ["espaco", "Espaço"],
];

export const ORBITA_PLAY_FRAMES: PlayPhotoFrame[] = [
  ...THEMES.map(([key, name]) => portrait(key, name)),
  { id: "orbita-orbita-play-portrait", name: "Órbita Play", url: "/play/frames/orbita-play-vertical.png", orientation: "portrait" },
  ...THEMES.map(([key, name]) => landscape(key, name)),
  { id: "orbita-orbita-play-landscape", name: "Órbita Play", url: "/play/frames/orbita-play-horizontal.png", orientation: "landscape" },
];
