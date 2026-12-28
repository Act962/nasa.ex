// Plinko (spec 0204): o prêmio vem do servidor, então o caminho da bolinha é montado para terminar na casa dele.
// Em cada fileira de pinos a bolinha vai para a esquerda ou para a direita; a casa final é o número de "direitas".

export const PLINKO_ROWS = 8;
export const PLINKO_SLOTS = PLINKO_ROWS + 1;

/** Distribui os prêmios pelas casas de forma espelhada: o centro e cada par de casas iguais (esquerda/direita)
 *  recebem o mesmo prêmio, com os prêmios no meio e os de "não ganhou" indo para as pontas. */
export function buildPlinkoSlots<Prize extends { id: string; isLosing: boolean }>(prizes: Prize[]): Prize[] {
  if (prizes.length === 0) return [];
  const ordered = [...prizes.filter((prize) => !prize.isLosing), ...prizes.filter((prize) => prize.isLosing)];
  const center = PLINKO_ROWS / 2;
  return Array.from({ length: PLINKO_SLOTS }, (_, slotIndex) => ordered[Math.abs(slotIndex - center) % ordered.length]);
}

/** Escolhe uma casa com esse prêmio (sorteando entre as iguais) e monta a sequência esquerda/direita até ela. */
export function plinkoPathToPrize(slots: { id: string }[], prizeId: string, random: () => number = Math.random): { slotIndex: number; moves: ("L" | "R")[] } {
  const candidates = slots.map((slot, index) => (slot.id === prizeId ? index : -1)).filter((index) => index >= 0);
  const slotIndex = candidates.length > 0 ? candidates[Math.floor(random() * candidates.length)] : Math.floor(PLINKO_SLOTS / 2);
  const moves: ("L" | "R")[] = [...Array<"R">(slotIndex).fill("R"), ...Array<"L">(PLINKO_ROWS - slotIndex).fill("L")];
  for (let index = moves.length - 1; index > 0; index -= 1) {
    const swapWith = Math.floor(random() * (index + 1));
    [moves[index], moves[swapWith]] = [moves[swapWith], moves[index]];
  }
  return { slotIndex, moves };
}
