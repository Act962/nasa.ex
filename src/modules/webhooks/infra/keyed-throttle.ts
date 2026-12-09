import type { Logger } from "@/modules/shared/ports";
import type { DeliveryThrottle } from "../ports";

/**
 * Fila por destino na memória do processo. Só limita (nunca é a fonte da verdade): a entrega já está gravada
 * como PENDING antes de entrar aqui. Com 2 instâncias o teto dobra, o que ainda protege o destino; se o processo
 * cair com itens na fila, a limpeza diária marca essas entregas como falha (`STALE_PENDING_MS`).
 */
export class KeyedThrottle implements DeliveryThrottle {
  private readonly running = new Map<string, number>();
  private readonly waiting = new Map<string, (() => Promise<void>)[]>();

  constructor(
    private readonly concurrency: number,
    private readonly queueLimit: number,
    private readonly logger: Logger,
  ) {}

  run(key: string, task: () => Promise<void>): boolean {
    const queue = this.waiting.get(key) ?? [];
    if ((this.running.get(key) ?? 0) < this.concurrency) {
      this.start(key, task);
      return true;
    }
    if (queue.length >= this.queueLimit) return false;
    queue.push(task);
    this.waiting.set(key, queue);
    return true;
  }

  private start(key: string, task: () => Promise<void>): void {
    this.running.set(key, (this.running.get(key) ?? 0) + 1);
    void task()
      .catch((error: unknown) => this.logger.error("entrega falhou fora do esperado", { key, error: String(error) }))
      .finally(() => this.next(key));
  }

  private next(key: string): void {
    const remaining = (this.running.get(key) ?? 1) - 1;
    if (remaining > 0) this.running.set(key, remaining);
    else this.running.delete(key);
    const queue = this.waiting.get(key);
    const nextTask = queue?.shift();
    if (queue && queue.length === 0) this.waiting.delete(key);
    if (nextTask) this.start(key, nextTask);
  }
}
