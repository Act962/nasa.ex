// Sorteio por peso (spec 0204, D-3). Função pura: o desconto do estoque fica no servidor.

export type PrizeCandidate = { id: string; weight: number; stockLeft: number | null; isActive: boolean };

export function eligiblePrizes<T extends PrizeCandidate>(prizes: T[]): T[] {
  return prizes.filter((prize) => prize.isActive && prize.weight > 0 && (prize.stockLeft === null || prize.stockLeft > 0));
}

/** `random` entre 0 e 1 (injetável para teste). Devolve null quando não há prêmio com estoque. */
export function pickPrize<T extends PrizeCandidate>(prizes: T[], random: number = Math.random()): T | null {
  const candidates = eligiblePrizes(prizes);
  const totalWeight = candidates.reduce((sum, prize) => sum + prize.weight, 0);
  if (totalWeight <= 0) return null;
  let threshold = random * totalWeight;
  for (const prize of candidates) {
    threshold -= prize.weight;
    if (threshold < 0) return prize;
  }
  return candidates[candidates.length - 1];
}
