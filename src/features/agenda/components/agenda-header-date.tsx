"use client";

import dayjs, { type Dayjs } from "dayjs";
import { MonthYearPicker, formatPeriodLabel } from "./agenda-toolbar";
import { isValidDayKey, useAgendaViewStore } from "../hooks/use-agenda-view-store";

// A data aberta na Agenda fica na barra de cima; no Mês, vira a escolha de mês e ano.
export function AgendaHeaderDate() {
  const view = useAgendaViewStore((state) => state.view);
  const dateKey = useAgendaViewStore((state) => state.dateKey);
  const savedOnKey = useAgendaViewStore((state) => state.savedOnKey);
  const patch = useAgendaViewStore((state) => state.patch);
  const isSameDaySave = savedOnKey === dayjs().format("YYYY-MM-DD") && isValidDayKey(dateKey);
  const date = isSameDaySave ? dayjs(dateKey) : dayjs();
  const label = <span className="whitespace-nowrap text-sm font-semibold sm:text-base">{formatPeriodLabel(view, date)}</span>;
  if (view !== "month") return label;
  const changeDate = (next: Dayjs) => patch({ dateKey: next.format("YYYY-MM-DD"), savedOnKey: dayjs().format("YYYY-MM-DD") });
  return (
    <>
      <MonthYearPicker date={date} onDateChange={changeDate} />
      <span className="sm:hidden">{label}</span>
    </>
  );
}
