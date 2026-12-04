// Prazo padrão da entrega depois que o card entra em "Em rota". Sem GPS do
// entregador, é a estimativa que o portal mostra ao cliente.
export const DELIVERY_ETA_MINUTES = 30;

const MINUTE_MS = 60_000;

export function deliveryEta(startedAt: Date, etaMinutes: number, now: Date) {
  const elapsedMs = Math.max(0, now.getTime() - startedAt.getTime());
  const totalMs = etaMinutes * MINUTE_MS;
  return {
    // Para em 95%: passou do prazo e ainda não foi entregue, a moto não "chega" sozinha.
    progress: Math.min(0.95, elapsedMs / totalMs),
    minutesLeft: Math.max(0, Math.ceil((totalMs - elapsedMs) / MINUTE_MS)),
  };
}
