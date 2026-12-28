import type { PlayGameTypeValue } from "./play-settings";

// Capas dos jogos (visual de espaço), em public/play/covers/. Imagens reais, não desenho em código.
export const PLAY_GAME_COVERS: Record<PlayGameTypeValue, string> = {
  ROULETTE: "/play/covers/roleta.jpg",
  SCRATCH: "/play/covers/raspadinha.jpg",
  CHEST: "/play/covers/bau.jpg",
  PLINKO: "/play/covers/plinko.jpg",
  MEMORY: "/play/covers/memoria.jpg",
  PUZZLE: "/play/covers/quebra-cabeca.jpg",
  WORD_SEARCH: "/play/covers/caca-palavras.jpg",
  QUIZ: "/play/covers/quiz.jpg",
  BINGO: "/play/covers/bingo.jpg",
  WORD_GAME: "/play/covers/adedonha.jpg",
  PHOTO: "/play/covers/foto-totem.jpg",
};

// Ícone de instalação de cada jogo: a capa com o logo Órbita Play, em public/play/icons/.
export function playGameIconPath(type: PlayGameTypeValue, size: 192 | 512): string {
  const coverName = PLAY_GAME_COVERS[type].split("/").pop()?.replace(".jpg", "") ?? "roleta";
  return `/play/icons/${coverName}-${size}.png`;
}

export const PLAY_GAME_HINTS: Record<PlayGameTypeValue, string> = {
  ROULETTE: "Gira a roda e para no prêmio",
  SCRATCH: "Raspa a tela com o dedo",
  CHEST: "Escolhe um entre nove baús",
  PLINKO: "Solta a bolinha e ela cai numa casa",
  MEMORY: "Acha os pares e ganha o sorteio",
  PUZZLE: "Monta a imagem e ganha o sorteio",
  WORD_SEARCH: "Acha as palavras e ganha o sorteio",
  QUIZ: "Perguntas com ranking no telão",
  BINGO: "Cartela no celular, sorteio no telão",
  WORD_GAME: "Letra sorteada, Stop! e ranking no telão",
  PHOTO: "Foto com a moldura da marca, QR e Instagram",
};
