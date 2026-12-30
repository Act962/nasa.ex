// Fila do cadastro sem internet (spec 0204, RF-14, CA-6). Fica no aparelho e sobe quando a conexão volta.

export type QueuedRegistration = {
  gameId: string;
  clientRoundId: string;
  responseJson: string | null;
  /** Cadastro rápido (RF-16); null no formulário do Órbita e no jogo livre. */
  quick?: { name: string; phone: string; email: string | null; acceptsPrivacy: boolean; acceptsContact: boolean; acceptsImage?: boolean; acceptsScreen?: boolean } | null;
  tracking: unknown;
  queuedAt: number;
  /** O servidor recusou os dados: fica guardado para consulta, sem reenviar. */
  rejectedAt?: number;
};

const STORAGE_KEY = "orbita-play:offline-registrations";
const MAX_QUEUED = 500;

function readQueue(): QueuedRegistration[] {
  if (typeof window === "undefined") return [];
  try {
    const parsed = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "[]");
    return Array.isArray(parsed) ? (parsed as QueuedRegistration[]) : [];
  } catch {
    return [];
  }
}

function writeQueue(queue: QueuedRegistration[]) {
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(queue.slice(-MAX_QUEUED)));
}

export function enqueueRegistration(registration: QueuedRegistration) {
  writeQueue([...readQueue().filter((item) => item.clientRoundId !== registration.clientRoundId), registration]);
}

export function pendingRegistrations(gameId: string): QueuedRegistration[] {
  return readQueue().filter((item) => item.gameId === gameId && !item.rejectedAt);
}

export function setAsideRegistration(clientRoundId: string) {
  writeQueue(readQueue().map((item) => (item.clientRoundId === clientRoundId ? { ...item, rejectedAt: Date.now() } : item)));
}

export function removeRegistration(clientRoundId: string) {
  writeQueue(readQueue().filter((item) => item.clientRoundId !== clientRoundId));
}

export function newClientRoundId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

/** Token do aparelho guardado por jogo: o APK reabre o jogo sem precisar do link de novo. */
export function rememberDeviceToken(gameId: string, token: string | null): string {
  const key = `orbita-play:device:${gameId}`;
  if (typeof window === "undefined") return token ?? "";
  if (token) {
    window.localStorage.setItem(key, token);
    return token;
  }
  return window.localStorage.getItem(key) ?? "";
}
