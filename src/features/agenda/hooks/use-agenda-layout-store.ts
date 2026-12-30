"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";

// Preferências de tela da Agenda que valem entre sessões, neste navegador: lateral aberta e ordem das agendas por empresa.

export type AgendaDisplayMode = "grid" | "list";

interface AgendaLayoutStore {
  isSidebarOpen: boolean;
  displayMode: AgendaDisplayMode;
  setDisplayMode: (displayMode: AgendaDisplayMode) => void;
  /** Colunas da lista: ordem, ocultas e largura (px). */
  listColumnOrder: string[] | null;
  listHiddenColumns: string[] | null;
  listColumnWidths: Record<string, number>;
  setListColumnOrder: (order: string[]) => void;
  setListHiddenColumns: (hidden: string[]) => void;
  setListColumnWidth: (columnId: string, width: number) => void;
  resetListColumns: () => void;
  agendaOrderByOrg: Record<string, string[]>;
  setSidebarOpen: (isSidebarOpen: boolean) => void;
  setAgendaOrder: (organizationId: string, agendaIds: string[]) => void;
}

export const useAgendaLayoutStore = create<AgendaLayoutStore>()(
  persist(
    (set) => ({
      // Aberta na primeira vez: é nela que ficam criar agenda e copiar o link (e os guias do Astro).
      isSidebarOpen: true,
      displayMode: "grid",
      setDisplayMode: (displayMode) => set({ displayMode }),
      listColumnOrder: null,
      listHiddenColumns: null,
      listColumnWidths: {},
      setListColumnOrder: (listColumnOrder) => set({ listColumnOrder }),
      setListHiddenColumns: (listHiddenColumns) => set({ listHiddenColumns }),
      setListColumnWidth: (columnId, width) => set((state) => ({ listColumnWidths: { ...state.listColumnWidths, [columnId]: width } })),
      resetListColumns: () => set({ listColumnOrder: null, listHiddenColumns: null, listColumnWidths: {} }),
      agendaOrderByOrg: {},
      setSidebarOpen: (isSidebarOpen) => set({ isSidebarOpen }),
      setAgendaOrder: (organizationId, agendaIds) =>
        set((state) => ({ agendaOrderByOrg: { ...state.agendaOrderByOrg, [organizationId]: agendaIds } })),
    }),
    { name: "agenda-layout" },
  ),
);

/** Agendas na ordem escolhida; as que não estão na lista (novas) vão para o fim, na ordem de sempre. */
export function sortAgendasByOrder<T extends { id: string }>(agendas: T[], order: string[] | undefined): T[] {
  if (!order || order.length === 0) return agendas;
  const position = new Map(order.map((agendaId, index) => [agendaId, index]));
  return [...agendas].sort((first, second) => (position.get(first.id) ?? Infinity) - (position.get(second.id) ?? Infinity));
}
