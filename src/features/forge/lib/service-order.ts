// O.S. a partir do orçamento aprovado (spec 0162). Funções puras: prazos, títulos e o plano
// de "Atualizar O.S. pelo orçamento", que nunca apaga nem mexe em subtarefa concluída.

export interface ServiceOrderItem {
  name: string;
  unit: string;
  quantity: number;
  dueDate: Date | null;
}

export interface ExistingSubtask {
  id: string;
  title: string;
  isDone: boolean;
  finishDate: Date | null;
}

export interface SubtaskToCreate {
  title: string;
  finishDate: Date;
  order: number;
}

export interface SubtaskToUpdate {
  id: string;
  title: string;
  finishDate: Date;
}

const TITLE_SEPARATOR = " · ";

export function formatProposalNumber(number: number): string {
  return String(number).padStart(4, "0");
}

export function buildServiceOrderTitle(proposal: { number: number; title: string }): string {
  return `O.S. nº ${proposal.number}${TITLE_SEPARATOR}${proposal.title}`.slice(0, 250);
}

export function buildServiceOrderDocument(number: number): string {
  return `Proposta ${formatProposalNumber(number)}`;
}

/** "40 m · Tubo inox sanitário". O nome no fim é a chave para casar item e subtarefa na sincronização. */
export function buildSubtaskTitle(item: Pick<ServiceOrderItem, "name" | "unit" | "quantity">): string {
  const quantity = item.quantity.toLocaleString("pt-BR", { maximumFractionDigits: 4 });
  return `${quantity} ${item.unit}${TITLE_SEPARATOR}${item.name}`.slice(0, 250);
}

function subtaskItemName(title: string): string {
  const separatorIndex = title.indexOf(TITLE_SEPARATOR);
  return separatorIndex >= 0 ? title.slice(separatorIndex + TITLE_SEPARATOR.length) : title;
}

/** Item sem prazo herda o prazo do serviço (RF-3, CA-2). */
export function resolveItemDueDate(item: Pick<ServiceOrderItem, "dueDate">, serviceDueDate: Date): Date {
  return item.dueDate ?? serviceDueDate;
}

export function buildSubtasks(items: ServiceOrderItem[], serviceDueDate: Date): SubtaskToCreate[] {
  return items.map((item, index) => ({
    title: buildSubtaskTitle(item),
    finishDate: resolveItemDueDate(item, serviceDueDate),
    order: index,
  }));
}

/** Itens que terminam depois do serviço (CB-6): aviso no editor, não bloqueio. */
export function countItemsAfterService(items: Pick<ServiceOrderItem, "dueDate">[], serviceDueDate: Date | null): number {
  if (!serviceDueDate) return 0;
  return items.filter((item) => item.dueDate != null && item.dueDate.getTime() > serviceDueDate.getTime()).length;
}

/**
 * "Atualizar O.S. pelo orçamento" (RF-9, CA-8). Casa cada item com a primeira subtarefa ainda
 * não usada que tem o mesmo nome. Concluída: fica como está. Aberta: atualiza título e data.
 * Sem par: cria. Subtarefa sem item correspondente não é apagada.
 */
export function planServiceOrderSync(params: {
  items: ServiceOrderItem[];
  subtasks: ExistingSubtask[];
  serviceDueDate: Date;
}): { toCreate: SubtaskToCreate[]; toUpdate: SubtaskToUpdate[] } {
  const usedSubtaskIds = new Set<string>();
  const toCreate: SubtaskToCreate[] = [];
  const toUpdate: SubtaskToUpdate[] = [];
  const nextOrder = params.subtasks.length;

  params.items.forEach((item) => {
    const match = params.subtasks.find(
      (subtask) => !usedSubtaskIds.has(subtask.id) && subtaskItemName(subtask.title) === item.name,
    );
    const title = buildSubtaskTitle(item);
    const finishDate = resolveItemDueDate(item, params.serviceDueDate);
    if (!match) {
      toCreate.push({ title, finishDate, order: nextOrder + toCreate.length });
      return;
    }
    usedSubtaskIds.add(match.id);
    if (match.isDone) return;
    const isSameDate = match.finishDate != null && match.finishDate.getTime() === finishDate.getTime();
    if (match.title !== title || !isSameDate) toUpdate.push({ id: match.id, title, finishDate });
  });

  return { toCreate, toUpdate };
}
