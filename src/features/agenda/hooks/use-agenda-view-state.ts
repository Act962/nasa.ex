"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import dayjs, { type Dayjs } from "dayjs";
import { useAgendaViewStore, isValidDayKey } from "./use-agenda-view-store";
import { EMPTY_ROOM_FILTERS, type AgendaRoomFilterState, type DayGrouping } from "../components/agenda-room-filters";
import type { AgendaView, MeetingTypeFilter } from "../components/agenda-toolbar";
import type { AppointmentStatusKey } from "../lib/appointment-status";
import type { PresenceState } from "../lib/presence";

const DAY_KEY_FORMAT = "YYYY-MM-DD";

type AgendaRef = { id: string; isActive: boolean };

/** Estado da tela da Agenda guardado na aba (spec 0192): volta igual depois de navegar. */
export function useAgendaViewState(agendas: AgendaRef[], organizationId: string | undefined) {
  const [isHydrated, setIsHydrated] = useState(false);
  const store = useAgendaViewStore();

  useEffect(() => {
    void Promise.resolve(useAgendaViewStore.persist.rehydrate()).then(() => setIsHydrated(true));
  }, []);

  useEffect(() => {
    if (isHydrated && organizationId) store.ensureOrganization(organizationId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isHydrated, organizationId]);

  const todayKey = dayjs().format(DAY_KEY_FORMAT);
  const isSameDaySave = store.savedOnKey === todayKey && isValidDayKey(store.dateKey);
  const date = useMemo<Dayjs>(
    () => (isSameDaySave && store.dateKey ? dayjs(store.dateKey) : dayjs()),
    [isSameDaySave, store.dateKey],
  );

  const defaultHidden = useMemo(
    () => agendas.filter((agenda) => !agenda.isActive).map((agenda) => agenda.id),
    [agendas],
  );
  const hiddenAgendaIds = useMemo(
    () => new Set(store.hiddenAgendaIds ?? defaultHidden),
    [store.hiddenAgendaIds, defaultHidden],
  );

  const hiddenAgendaIdsRef = useRef(hiddenAgendaIds);
  hiddenAgendaIdsRef.current = hiddenAgendaIds;

  // Funções estáveis: a tela usa algumas dentro de useMemo.
  const setters = useMemo(() => {
    const patch = (changes: Parameters<typeof store.patch>[0]) => useAgendaViewStore.getState().patch(changes);
    return {
      setView: (view: AgendaView) => patch({ view }),
      setDate: (next: Dayjs) =>
        patch({ dateKey: next.format(DAY_KEY_FORMAT), savedOnKey: dayjs().format(DAY_KEY_FORMAT) }),
      setHiddenAgendaIds: (update: (current: Set<string>) => Set<string>) =>
        patch({ hiddenAgendaIds: [...update(hiddenAgendaIdsRef.current)] }),
      setStatusFilter: (statusFilter: AppointmentStatusKey | null) => patch({ statusFilter }),
      setMeetingType: (meetingType: MeetingTypeFilter) => patch({ meetingType }),
      setOnlyMine: (onlyMine: boolean) => patch({ onlyMine }),
      setSearch: (search: string) => patch({ search }),
      setRoomFilters: (roomFilters: AgendaRoomFilterState) => patch({ roomFilters }),
      setDayGrouping: (dayGrouping: DayGrouping) => patch({ dayGrouping }),
      setPresenceFilter: (presenceFilter: PresenceState | null) => patch({ presenceFilter }),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return {
    ...setters,
    isHydrated,
    view: store.view,
    date,
    hiddenAgendaIds,
    statusFilter: store.statusFilter,
    meetingType: store.meetingType,
    onlyMine: store.onlyMine,
    search: store.search,
    roomFilters: store.roomFilters ?? EMPTY_ROOM_FILTERS,
    dayGrouping: store.dayGrouping,
    presenceFilter: store.presenceFilter,
  };
}
