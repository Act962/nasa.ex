// Chave do visitante do Foto Totem, guardada no navegador por jogo (spec 0216, RF-4). Só o navegador conhece a chave.

const storageKeyFor = (gameId: string) => `orbita-play-visitor:${gameId}`;

function newVisitorKey(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function readVisitorKey(gameId: string): string | null {
  try {
    return window.localStorage.getItem(storageKeyFor(gameId));
  } catch {
    return null;
  }
}

/** Lê a chave do jogo; sem chave, cria e guarda. Navegador sem armazenamento recebe uma chave só desta visita. */
export function ensureVisitorKey(gameId: string): string {
  const existing = readVisitorKey(gameId);
  if (existing) return existing;
  const created = newVisitorKey();
  try {
    window.localStorage.setItem(storageKeyFor(gameId), created);
  } catch {
    // Modo anônimo sem armazenamento: vale só nesta visita.
  }
  return created;
}

/** "Não é você?" (RF-7): troca a chave, e o próximo QR pede o cadastro. */
export function resetVisitorKey(gameId: string): string {
  try {
    window.localStorage.removeItem(storageKeyFor(gameId));
  } catch {
    // Sem armazenamento: nada a apagar.
  }
  return ensureVisitorKey(gameId);
}
