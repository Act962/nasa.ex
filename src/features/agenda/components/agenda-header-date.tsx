"use client";

import dayjs from "dayjs";
import { formatPeriodLabel } from "./agenda-toolbar";
import { isValidDayKey, useAgendaViewStore } from "../hooks/use-agenda-view-store";

// Celular: a data aberta na Agenda vai para a barra de cima, no lugar dos selos.
export function AgendaHeaderDate() {
  const view = useAgendaViewStore((state) => state.view);
  const dateKey = useAgendaViewStore((state) => state.dateKey);
  const savedOnKey = useAgendaViewStore((state) => state.savedOnKey);
  const isSameDaySave = savedOnKey === dayjs().format("YYYY-MM-DD") && isValidDayKey(dateKey);
  const date = isSameDaySave ? dayjs(dateKey) : dayjs();
  return <span className="text-sm font-semibold">{formatPeriodLabel(view, date)}</span>;
}
