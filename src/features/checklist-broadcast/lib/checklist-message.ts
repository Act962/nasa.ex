// Monta o texto do checklist enviado ao grupo do WhatsApp. Funções puras — sem banco nem rede.

export type ChecklistAudience = "TEAM" | "CLIENT";

export type ChecklistItemStatus = "done" | "overdue" | "due_soon" | "open";

export interface ChecklistPerson {
  id: string;
  name: string;
  phone: string | null;
}

export interface ChecklistItemInput {
  id: string;
  title: string;
  isDone: boolean;
  finishDate: Date | null;
  groupId: string | null;
  order: number;
  responsibles: ChecklistPerson[];
}

export interface ChecklistGroupInput {
  id: string;
  name: string;
  order: number;
}

export interface ChecklistSnapshot {
  actionTitle: string;
  actionDueDate: Date | null;
  items: ChecklistItemInput[];
  groups: ChecklistGroupInput[];
}

export interface ChecklistBuildOptions {
  audience: ChecklistAudience;
  now: Date;
  timeZone: string;
  attentionWindowDays: number;
}

export interface PendingAssignment {
  itemTitle: string;
  status: Exclude<ChecklistItemStatus, "done">;
  finishDateLabel: string | null;
  daysFromToday: number | null;
  responsibles: ChecklistPerson[];
}

export interface ChecklistSummary {
  total: number;
  done: number;
  overdue: number;
  dueSoon: number;
}

export interface ChecklistMessage {
  text: string;
  summary: ChecklistSummary;
  pending: PendingAssignment[];
}

export const DEFAULT_TIME_ZONE = "America/Sao_Paulo";

const MS_PER_DAY = 24 * 60 * 60 * 1000;

export function toLocalDateKey(date: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const partOf = (type: string) =>
    parts.find((part) => part.type === type)?.value ?? "";
  return `${partOf("year")}-${partOf("month")}-${partOf("day")}`;
}

export function daysBetweenKeys(fromKey: string, toKey: string): number {
  const fromMs = Date.parse(`${fromKey}T00:00:00Z`);
  const toMs = Date.parse(`${toKey}T00:00:00Z`);
  return Math.round((toMs - fromMs) / MS_PER_DAY);
}

export function formatDayMonth(date: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone,
    day: "2-digit",
    month: "2-digit",
  }).format(date);
}

export function classifyItem(
  item: Pick<ChecklistItemInput, "isDone" | "finishDate">,
  options: Pick<
    ChecklistBuildOptions,
    "now" | "timeZone" | "attentionWindowDays"
  >,
): ChecklistItemStatus {
  if (item.isDone) return "done";
  if (!item.finishDate) return "open";
  const todayKey = toLocalDateKey(options.now, options.timeZone);
  const finishKey = toLocalDateKey(item.finishDate, options.timeZone);
  const daysFromToday = daysBetweenKeys(todayKey, finishKey);
  if (daysFromToday < 0) return "overdue";
  if (daysFromToday <= options.attentionWindowDays) return "due_soon";
  return "open";
}

export function firstName(fullName: string): string {
  return fullName.trim().split(/\s+/)[0] ?? fullName;
}

function orderItems(snapshot: ChecklistSnapshot) {
  const byOrder = <T extends { order: number }>(left: T, right: T) =>
    left.order - right.order;
  const groups = [...snapshot.groups].sort(byOrder);
  const knownGroupIds = new Set(groups.map((group) => group.id));
  const ungrouped = snapshot.items
    .filter((item) => !item.groupId || !knownGroupIds.has(item.groupId))
    .sort(byOrder);
  const grouped = groups.map((group) => ({
    group,
    items: snapshot.items
      .filter((item) => item.groupId === group.id)
      .sort(byOrder),
  }));
  return { ungrouped, grouped };
}

function teamLine(
  item: ChecklistItemInput,
  status: ChecklistItemStatus,
  options: ChecklistBuildOptions,
): string {
  if (status === "done") return `✅ ${item.title}`;
  const owners = item.responsibles.map((person) => firstName(person.name));
  const ownerLabel = owners.length > 0 ? owners.join(", ") : "sem responsável";
  const details = [ownerLabel];
  if (item.finishDate) {
    const dateLabel = formatDayMonth(item.finishDate, options.timeZone);
    details.push(
      status === "overdue" ? `*venceu ${dateLabel}*` : `até ${dateLabel}`,
    );
  }
  const icon = status === "overdue" ? "⚠️" : "⬜";
  return `${icon} ${item.title} — ${details.join(" · ")}`;
}

function clientLine(item: ChecklistItemInput): string {
  return item.isDone ? `✅ ${item.title}` : `🔄 ${item.title} — em produção`;
}

export function buildChecklistMessage(
  snapshot: ChecklistSnapshot,
  options: ChecklistBuildOptions,
): ChecklistMessage {
  const isClient = options.audience === "CLIENT";
  const todayKey = toLocalDateKey(options.now, options.timeZone);
  const summary: ChecklistSummary = {
    total: 0,
    done: 0,
    overdue: 0,
    dueSoon: 0,
  };
  const pending: PendingAssignment[] = [];

  const describe = (item: ChecklistItemInput) => {
    const status = classifyItem(item, options);
    summary.total += 1;
    if (status === "done") summary.done += 1;
    if (status === "overdue") summary.overdue += 1;
    if (status === "due_soon") summary.dueSoon += 1;
    if (status !== "done") {
      pending.push({
        itemTitle: item.title,
        status,
        finishDateLabel: item.finishDate
          ? formatDayMonth(item.finishDate, options.timeZone)
          : null,
        daysFromToday: item.finishDate
          ? daysBetweenKeys(
              todayKey,
              toLocalDateKey(item.finishDate, options.timeZone),
            )
          : null,
        responsibles: item.responsibles,
      });
    }
    return isClient ? clientLine(item) : teamLine(item, status, options);
  };

  const lines: string[] = [`📋 *${snapshot.actionTitle}*`];
  if (snapshot.actionDueDate) {
    const dueLabel = formatDayMonth(snapshot.actionDueDate, options.timeZone);
    lines.push(
      isClient
        ? `Previsão de entrega: *${dueLabel}*`
        : `Prazo da demanda: *${dueLabel}*`,
    );
  }

  const { ungrouped, grouped } = orderItems(snapshot);
  const bodyLines: string[] = [];
  for (const item of ungrouped) bodyLines.push(describe(item));
  for (const { group, items } of grouped) {
    if (items.length === 0) continue;
    if (!isClient) {
      if (bodyLines.length > 0) bodyLines.push("");
      bodyLines.push(`*${group.name}*`);
    }
    for (const item of items) bodyLines.push(describe(item));
  }

  if (bodyLines.length === 0) {
    lines.push("", "Nenhum item no checklist ainda.");
  } else {
    lines.push("", ...bodyLines, "");
    lines.push(
      isClient
        ? `Progresso: ${summary.done} de ${summary.total} etapas concluídas`
        : `Progresso: ${summary.done} de ${summary.total} concluídos`,
    );
  }

  return { text: lines.join("\n"), summary, pending };
}

export function hasAttention(summary: ChecklistSummary): boolean {
  return summary.overdue + summary.dueSoon > 0;
}
