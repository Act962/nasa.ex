// Letra sorteada e pontos da Adedonha (spec 0205, RF-8 e RF-9). Funções puras.

const EASY_LETTERS = "ABCDEFGHIJLMNOPQRSTUV".split("");
const HARD_LETTERS = ["K", "W", "X", "Y", "Z"];

export const WORD_GAME_POINTS = { unique: 10, repeated: 5, invalid: 0 } as const;

type RandomSource = () => number;

/** Sorteia uma letra que ainda não saiu na partida. Se acabaram, volta a usar todas. */
export function drawWordGameLetter(usedLetters: string[], includeHardLetters: boolean, random: RandomSource = Math.random): string {
  const pool = includeHardLetters ? [...EASY_LETTERS, ...HARD_LETTERS] : EASY_LETTERS;
  const usedSet = new Set(usedLetters);
  const available = pool.filter((letter) => !usedSet.has(letter));
  const source = available.length > 0 ? available : pool;
  return source[Math.floor(random() * source.length)];
}

/** "São Paulo" = "sao paulo": sem acento, minúsculas, espaços das pontas e repetidos. */
export function normalizeWordAnswer(answer: string): string {
  return answer
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

export function startsWithLetter(answer: string, letter: string): boolean {
  const normalized = normalizeWordAnswer(answer);
  return normalized.length > 0 && normalized[0] === normalizeWordAnswer(letter);
}

export type WordGamePlayerRound = {
  playerId: string;
  /** Resposta por categoria (índice da categoria). */
  answers: string[];
  /** Categorias anuladas pelo admin. */
  annulled: number[];
};

export type WordGameRoundScore = { playerId: string; points: number[]; total: number };

/** Vazia, letra errada ou anulada: 0. Só daquela pessoa: 10. Repetida por outro jogador: 5. */
export function scoreWordGameRound(letter: string, categoryCount: number, players: WordGamePlayerRound[]): WordGameRoundScore[] {
  const validAnswer = (player: WordGamePlayerRound, categoryIndex: number): string | null => {
    if (player.annulled.includes(categoryIndex)) return null;
    const answer = player.answers[categoryIndex] ?? "";
    return startsWithLetter(answer, letter) ? normalizeWordAnswer(answer) : null;
  };
  const counts = Array.from({ length: categoryCount }, (_unused, categoryIndex) => {
    const countByAnswer = new Map<string, number>();
    for (const player of players) {
      const answer = validAnswer(player, categoryIndex);
      if (answer) countByAnswer.set(answer, (countByAnswer.get(answer) ?? 0) + 1);
    }
    return countByAnswer;
  });
  return players.map((player) => {
    const points = Array.from({ length: categoryCount }, (_unused, categoryIndex) => {
      const answer = validAnswer(player, categoryIndex);
      if (!answer) return WORD_GAME_POINTS.invalid;
      return (counts[categoryIndex].get(answer) ?? 0) > 1 ? WORD_GAME_POINTS.repeated : WORD_GAME_POINTS.unique;
    });
    return { playerId: player.playerId, points, total: points.reduce<number>((sum, value) => sum + value, 0) };
  });
}
