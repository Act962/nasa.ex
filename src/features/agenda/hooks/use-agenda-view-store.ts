"use client";

import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import type { AgendaView, MeetingTypeFilter } from "../components/agenda-toolbar";
import type { AgendaRoomFilterState, DayGrouping } from "../components/agenda-room-filters";
import type { AppointmentStatusKey } from "../lib/appointment-status";
import type { PresenceState } from "../lib/presence";

// Lembra como a pessoa deixou a Agenda (visão, dia, filtros, rolagem) enquanto a aba estiver aberta:
// ao voltar de outra tela, ela reaparece igual.

const DAY_KEY_FORMAT_LENGTH = 10;

export interface AgendaViewSnapshot {
  view: AgendaView;
  /** Dia aberto, "AAAA-MM-DD". */
  dateKey: string | null;
  /** Dia em que foi guardado: em outro dia a Agenda volta para hoje. */
  savedOnKey: string | null;
  /** null = padrão (só as agendas inativas ficam ocultas). */
  hiddenAgendaIds: string[] | null;
  statusFilter: AppointmentStatusKey | null;
  meetingType: MeetingTypeFilter;
  onlyMine: boolean;
  search: string;
  roomFilters: AgendaRoomFilterState | null;
  dayGrouping: DayGrouping;
  presenceFilter: PresenceState | null;
  /** Rolagem da grade de horários, ligada às colunas que estavam abertas. */
  gridScroll: { key: string; top: number } | null;
}

const DEFAULT_SNAPSHOT: AgendaViewSnapshot = {
  view: "day",
  dateKey: null,
  savedOnKey: null,
  hiddenAgendaIds: null,
  statusFilter: null,
  meetingType: "ALL",
  onlyMine: false,
  search: "",
  roomFilters: null,
  dayGrouping: "agenda",
  presenceFilter: null,
  gridScroll: null,
};

interface AgendaViewStore extends AgendaViewSnapshot {
  organizationId: string | null;
  patch: (changes: Partial<AgendaViewSnapshot>) => void;
  /** Troca de empresa apaga o que era da outra (ids de agenda e sala não valem aqui). */
  ensureOrganization: (organizationId: string) => void;
}

export const useAgendaViewStore = create<AgendaViewStore>()(
  persist(
    (set, get) => ({
      ...DEFAULT_SNAPSHOT,
      organizationId: null,
      patch: (changes) => set(changes),
      ensureOrganization: (organizationId) => {
        if (get().organizationId === organizationId) return;
        set({ ...DEFAULT_SNAPSHOT, organizationId });
      },
    }),
    {
      name: "agenda-view",
      storage: createJSONStorage(() => sessionStorage),
      skipHydration: true,
      partialize: ({ patch: _patch, ensureOrganization: _ensure, ...snapshot }) => snapshot,
    },
  ),
);

export function isValidDayKey(dayKey: string | null): dayKey is string {
  return typeof dayKey === "string" && dayKey.length === DAY_KEY_FORMAT_LENGTH;
}
