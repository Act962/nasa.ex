import dayjs from "dayjs";

/** Quando o cliente entrou na jornada: "hoje às 14:32", "ontem às 09:10", "em 20/12". */
export function describeAddedAt(addedAt: Date | string): string {
  const date = dayjs(addedAt);
  const daysAgo = dayjs().startOf("day").diff(date.startOf("day"), "day");
  if (daysAgo <= 0) return `hoje às ${date.format("HH:mm")}`;
  if (daysAgo === 1) return `ontem às ${date.format("HH:mm")}`;
  return `em ${date.format("DD/MM")}`;
}

/** Prazo de um item em palavras: "venceu ontem", "até hoje", "até 26/12". */
export function describeDueDate(finishDate: Date | string, isOverdue: boolean): string {
  const daysAgo = dayjs().startOf("day").diff(dayjs(finishDate).startOf("day"), "day");
  if (isOverdue) return daysAgo <= 0 ? "venceu hoje" : daysAgo === 1 ? "venceu ontem" : `venceu há ${daysAgo} dias`;
  if (daysAgo === 0) return "até hoje";
  if (daysAgo === -1) return "até amanhã";
  return `até ${dayjs(finishDate).format("DD/MM")}`;
}
