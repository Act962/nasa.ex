"use client";

import { sortAgendasByOrder, useAgendaLayoutStore } from "../hooks/use-agenda-layout-store";
import { useEffect, useMemo, useState } from "react";
import dayjs, { type Dayjs } from "dayjs";
import "dayjs/locale/pt-br";
import { CalendarDaysIcon, CalendarIcon, LayoutGridIcon, ListIcon } from "lucide-react";
import { AgendaListTable, type ListAppointment } from "./agenda-list-table";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { authClient } from "@/lib/auth-client";
import { useIsMobileOrTablet } from "@/hooks/use-mobile";
import { cn } from "@/lib/utils";
import { buildVariableHolidays } from "@/features/public-calendar/utils/holidays";
import { useLeadBirthdays } from "@/features/leads/hooks/use-lead-birthday";
import { ViewAppointment } from "@/features/trackings/components/calendar/view-appointment";
import {
  useAgendaWorkingHours,
  useDeleteAgenda,
  useDuplicateAgenda,
  useQueryAppointmentsByOrg,
  useRescheduleAppointment,
  useSuspenseAgendas,
  useToggleActiveAgenda,
} from "../hooks/use-agenda";
import { buildAgendaColorMap } from "../lib/agenda-colors";
import {
  APPOINTMENT_STATUSES,
  isAppointmentStatusKey,
  type AppointmentStatusKey,
} from "../lib/appointment-status";
import { AgendaMonthCalendar, type AgendaAppointment } from "./agenda-month-calendar";
import { AgendaSidebar, describeAgenda, type AgendaSidebarAgenda } from "./agenda-sidebar";
import { AgendaTimeGrid, type TimeGridColumn } from "./agenda-time-grid";
import {
  AgendaSummary,
  AgendaToolbar,
  FilterChip,
  type AgendaView,
} from "./agenda-toolbar";
import { AgendaQuickMenu } from "./quick-menu/agenda-quick-menu";
import { useAgendaProcedures, useAgendaRooms, useAgendaVocabulary } from "../hooks/use-agenda-rooms";
import {
  ALL_FILTER_VALUE,
  AgendaRoomFilters,
  NO_ROOM_FILTER_VALUE,
  type AgendaRoomFilterState,
} from "./agenda-room-filters";
import { ManageRoomsDialog } from "./manage-rooms-dialog";
import { RescheduleListSheet } from "./reschedule-list-sheet";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { LeadSidebar } from "@/features/tracking-chat/components/lead-sidebar/lead-sidebar";
import { useAgendaDayRealtime } from "../hooks/use-agenda-presence";
import { useAgendaViewState } from "../hooks/use-agenda-view-state";
import { useSetAppointmentRoom } from "../hooks/use-agenda-rooms";
import { useTourStore } from "@/features/tour/store";
import { GUIDE_ANCHORS } from "@/features/astro-guides/lib/anchors";
import { CreateAgendaModal } from "./create-agenda-modal";
import { CreateAppointmentModal } from "./create-appointment-modal";
import { DeleteAgendaModal } from "./delete-agenda-modal";
import { DayMarkers } from "./day-markers";
import type { DayBirthday } from "./birthday-reminder";

dayjs.locale("pt-br");

// Tela inicial da Agenda (spec 0184): o dia com uma coluna por agenda, semana e mês, resumo que filtra.

const DAY_KEY_FORMAT = "YYYY-MM-DD";
const MONTH_GRID_DAYS = 42;
const MAX_WORKING_HOURS_AGENDAS = 50;
// Celular: cabem duas colunas e um pedaço da terceira, para mostrar que há mais ao lado.
const DAY_COLUMN_WIDTH_COMPACT = "calc((100vw - 2rem - 56px) / 2.4)";

type OrgAppointment = ListAppointment;

function computePeriod(view: AgendaView, date: Dayjs) {
  if (view === "day") return { start: date.startOf("day"), days: 1 };
  if (view === "week") return { start: date.startOf("day").subtract(date.day(), "day"), days: 7 };
  const monthStart = date.startOf("month");
  return { start: monthStart.subtract(monthStart.day(), "day"), days: MONTH_GRID_DAYS };
}

const onlyDigits = (value: string) => value.replace(/\D/g, "");

function matchesSearch(appointment: OrgAppointment, search: string): boolean {
  const term = search.trim().toLowerCase();
  if (!term) return true;
  const digits = onlyDigits(term);
  const texts = [appointment.lead?.name, appointment.lead?.email, appointment.title, appointment.orgProject?.name];
  if (texts.some((text) => text?.toLowerCase().includes(term))) return true;
  return digits.length >= 3 && onlyDigits(appointment.lead?.phone ?? "").includes(digits);
}

function matchesRoomFilters(appointment: OrgAppointment, filters: AgendaRoomFilterState): boolean {
  if (filters.roomId === NO_ROOM_FILTER_VALUE && appointment.room) return false;
  if (filters.roomId !== ALL_FILTER_VALUE && filters.roomId !== NO_ROOM_FILTER_VALUE && appointment.room?.id !== filters.roomId) return false;
  if (filters.procedureTagId === ALL_FILTER_VALUE) return true;
  return (appointment.procedures ?? []).some((procedure) => procedure.tag.id === filters.procedureTagId);
}

const SIDEBAR_GUIDE_ANCHOR_IDS = [GUIDE_ANCHORS.agendaNewButton.id, GUIDE_ANCHORS.agendaCopyLinkButton.id];

export const AgendaList = ({ isEmbedded = false }: { isEmbedded?: boolean } = {}) => {
  const { data } = useSuspenseAgendas();
  const { data: activeOrganization } = authClient.useActiveOrganization();
  const agendaOrder = useAgendaLayoutStore((state) => (activeOrganization?.id ? state.agendaOrderByOrg[activeOrganization.id] : undefined));
  const setAgendaOrder = useAgendaLayoutStore((state) => state.setAgendaOrder);
  const isSidebarOpen = useAgendaLayoutStore((state) => state.isSidebarOpen);
  const setSidebarOpen = useAgendaLayoutStore((state) => state.setSidebarOpen);
  // A lateral começa recolhida; um guia do Astro que aponta para ela (criar agenda, copiar link) a abre.
  const tourSelector = useTourStore((state) => (state.isActive ? state.steps[state.stepIndex]?.selector : undefined));
  useEffect(() => {
    if (!tourSelector) return;
    if (SIDEBAR_GUIDE_ANCHOR_IDS.some((anchorId) => tourSelector.includes(anchorId))) setSidebarOpen(true);
  }, [tourSelector, setSidebarOpen]);
  const displayMode = useAgendaLayoutStore((state) => state.displayMode);
  const setDisplayMode = useAgendaLayoutStore((state) => state.setDisplayMode);
  const agendas: AgendaSidebarAgenda[] = useMemo(() => sortAgendasByOrder(data.agendas, agendaOrder), [data.agendas, agendaOrder]);
  const { data: session } = authClient.useSession();
  const currentUserId = session?.user?.id;
  const isCompactScreen = useIsMobileOrTablet();

  const {
    isHydrated, view, setView, date, setDate, hiddenAgendaIds, setHiddenAgendaIds, statusFilter, setStatusFilter,
    meetingType, setMeetingType, onlyMine, setOnlyMine, search, setSearch, roomFilters, setRoomFilters,
    dayGrouping, setDayGrouping,
  } = useAgendaViewState(agendas, activeOrganization?.id);
  const [isManageRoomsOpen, setIsManageRoomsOpen] = useState(false);
  const { rooms } = useAgendaRooms();
  const { procedures } = useAgendaProcedures();
  const { vocabulary } = useAgendaVocabulary();
  useAgendaDayRealtime(activeOrganization?.id);
  const specialties = useMemo(
    () => [...new Set(agendas.map((agenda) => agenda.specialty?.trim()).filter((specialty): specialty is string => !!specialty))].sort(),
    [agendas],
  );

  const [createAppointment, setCreateAppointment] = useState<{
    startsAt: Dayjs;
    agendaId?: string;
    withTime: boolean;
    name?: string;
    phone?: string;
  } | null>(null);
  const [isRescheduleOpen, setIsRescheduleOpen] = useState(false);
  const [viewAppointmentId, setViewAppointmentId] = useState<string | null>(null);
  const [leadPanel, setLeadPanel] = useState<{ leadId: string; conversationId: string } | null>(null);
  const [isCreateAgendaOpen, setIsCreateAgendaOpen] = useState(false);
  const [agendaToDelete, setAgendaToDelete] = useState<string | null>(null);

  const rescheduleAppointment = useRescheduleAppointment();
  const setAppointmentRoom = useSetAppointmentRoom();
  const moveAppointment = (
    appointment: AgendaAppointment,
    target: { startsAt: Date; endsAt: Date; roomId?: string | null },
  ) => {
    const isTimeChanged = !dayjs(appointment.startsAt).isSame(target.startsAt);
    if (!isTimeChanged) {
      if (target.roomId !== undefined) setAppointmentRoom.mutate({ appointmentId: appointment.id, roomId: target.roomId });
      return;
    }
    // Horário e sala vão juntos: o servidor confere a sala de destino, não a antiga.
    rescheduleAppointment.mutate(
      {
        appointmentId: appointment.id,
        startsAt: target.startsAt.toISOString(),
        endsAt: target.endsAt.toISOString(),
        roomId: target.roomId,
      },
      { onSuccess: () => toast.success(`Movido para ${dayjs(target.startsAt).format("DD/MM [às] HH:mm")}`) },
    );
  };
  const duplicateAgenda = useDuplicateAgenda();
  const deleteAgenda = useDeleteAgenda();
  const toggleActiveAgenda = useToggleActiveAgenda();

  // Cor fixa pela ordem original: reordenar não troca a cor de ninguém.
  const colorMap = useMemo(() => buildAgendaColorMap(data.agendas), [data.agendas]);
  const specialistByAgenda = useMemo(
    () =>
      Object.fromEntries(
        data.agendas.map((agenda: AgendaSidebarAgenda) => [
          agenda.id,
          agenda.responsibles.map((responsible) => responsible.user.name).join(", ") || agenda.specialty || "",
        ]),
      ),
    [data.agendas],
  );
  const bookingBaseUrl = `${process.env.NEXT_PUBLIC_BASE_URL}/agenda/${data.organization?.slug}`;

  // ── Período e dados ───────────────────────────────────────────────────────
  const { start: periodStart, days: periodDays } = computePeriod(view, date);
  const periodStartKey = periodStart.format(DAY_KEY_FORMAT);
  const period = useMemo(() => {
    const start = dayjs(periodStartKey);
    return {
      from: start.toDate(),
      to: start.add(periodDays, "day").toDate(),
      dates: Array.from({ length: periodDays }, (_, index) => start.add(index, "day")),
    };
  }, [periodStartKey, periodDays]);

  const { appointments: periodAppointments, isFetching } = useQueryAppointmentsByOrg(undefined, {
    from: period.from,
    to: period.to,
  });
  // O menu rápido mostra os próximos agendamentos, não só os do período aberto.
  const [upcomingFrom] = useState(() => dayjs().startOf("day").toDate());
  const { appointments: upcomingAppointments } = useQueryAppointmentsByOrg(undefined, { from: upcomingFrom });

  const visibleAgendas = useMemo(
    () =>
      agendas.filter(
        (agenda) =>
          !hiddenAgendaIds.has(agenda.id) &&
          (!onlyMine || agenda.responsibles.some((responsible) => responsible.userId === currentUserId)) &&
          (roomFilters.specialty === ALL_FILTER_VALUE || agenda.specialty?.trim() === roomFilters.specialty),
      ),
    [agendas, hiddenAgendaIds, onlyMine, currentUserId, roomFilters.specialty],
  );
  const visibleAgendaIds = useMemo(() => new Set(visibleAgendas.map((agenda) => agenda.id)), [visibleAgendas]);

  const workingHours = useAgendaWorkingHours({
    agendaIds: visibleAgendas.slice(0, MAX_WORKING_HOURS_AGENDAS).map((agenda) => agenda.id),
    dates: period.dates.map((day) => day.format(DAY_KEY_FORMAT)),
    enabled: view !== "month",
  });
  const workingHoursByKey = useMemo(
    () => new Map(workingHours.map((entry) => [`${entry.agendaId}:${entry.date}`, entry])),
    [workingHours],
  );

  const birthdaysQuery = useLeadBirthdays(
    { from: period.dates[0]!.format(DAY_KEY_FORMAT), to: period.dates[period.dates.length - 1]!.format(DAY_KEY_FORMAT) },
    view !== "month",
  );
  const birthdaysByDay = useMemo(() => {
    const map = new Map<string, DayBirthday[]>();
    for (const birthday of birthdaysQuery.data?.birthdays ?? []) {
      map.set(birthday.day, [...(map.get(birthday.day) ?? []), birthday]);
    }
    return map;
  }, [birthdaysQuery.data]);
  const birthdayDiscount = birthdaysQuery.data?.discount ?? null;
  const variableHolidays = useMemo(() => buildVariableHolidays(new Set(period.dates.map((day) => day.year()))), [period.dates]);

  // ── Filtros: agenda, tipo e busca entram no resumo; o status filtra só a grade ──
  const filteredAppointments = useMemo(
    () =>
      (periodAppointments as OrgAppointment[]).filter(
        (appointment) =>
          visibleAgendaIds.has(appointment.agendaId) &&
          (meetingType === "ALL" || (appointment.meetingType ?? "ONLINE") === meetingType) &&
          matchesRoomFilters(appointment, roomFilters) &&
          matchesSearch(appointment, search),
      ),
    [periodAppointments, visibleAgendaIds, meetingType, search, roomFilters],
  );
  const statusCounts = useMemo(() => {
    const counts = Object.fromEntries(APPOINTMENT_STATUSES.map((status) => [status, 0])) as Record<AppointmentStatusKey, number>;
    for (const appointment of filteredAppointments) {
      if (isAppointmentStatusKey(appointment.status)) counts[appointment.status] += 1;
    }
    return counts;
  }, [filteredAppointments]);
  const shownAppointments = useMemo(
    () =>
      filteredAppointments.filter(
        (appointment) =>
          !statusFilter || appointment.status === statusFilter,
      ),
    [filteredAppointments, statusFilter],
  );

  const countsByAgenda = useMemo(() => {
    const counts = new Map<string, number>();
    for (const appointment of periodAppointments) {
      if (appointment.status === "CANCELLED") continue;
      counts.set(appointment.agendaId, (counts.get(appointment.agendaId) ?? 0) + 1);
    }
    return counts;
  }, [periodAppointments]);

  // ── Colunas ───────────────────────────────────────────────────────────────
  const dayKey = date.format(DAY_KEY_FORMAT);
  const isRoomDay = view === "day" && dayGrouping === "room" && rooms.length > 0;
  const columns: TimeGridColumn[] = useMemo(() => {
    if (view === "day" && isRoomDay) {
      // Visão por sala (spec 0192, RF-22): uma coluna por sala e uma para quem ainda não tem sala (RF-19).
      const dayAppointments = shownAppointments.filter((appointment) => dayjs(appointment.startsAt).format(DAY_KEY_FORMAT) === dayKey);
      // Sala desativada com agendamento no dia continua na tela; senão a consulta sumiria desta visão.
      const activeRoomIds = new Set(rooms.map((room) => room.id));
      const inactiveRooms = new Map<string, string>();
      for (const { room } of dayAppointments) {
        if (room && !activeRoomIds.has(room.id)) inactiveRooms.set(room.id, `${room.name} (desativada)`);
      }
      const roomColumns = [
        ...rooms.map((room) => ({ id: room.id, name: room.name })),
        ...[...inactiveRooms].map(([id, name]) => ({ id, name })),
        { id: NO_ROOM_FILTER_VALUE, name: `Sem ${vocabulary.roomLabel.toLowerCase()}` },
      ];
      return roomColumns.map((room) => {
        const roomAppointments = dayAppointments.filter((appointment) =>
          room.id === NO_ROOM_FILTER_VALUE ? !appointment.room : appointment.room?.id === room.id,
        );
        return {
          key: `room-${room.id}`,
          day: dayjs(dayKey),
          roomId: room.id === NO_ROOM_FILTER_VALUE ? null : room.id,
          appointments: roomAppointments,
          ranges: null,
          isBlocked: false,
          header: (
            <AgendaColumnHeader
              color="#64748b"
              name={room.name}
              description={room.id === NO_ROOM_FILTER_VALUE ? "Ainda não escolhido" : vocabulary.roomLabel}
              count={roomAppointments.filter((appointment) => appointment.status !== "CANCELLED").length}
            />
          ),
        };
      });
    }
    if (view === "day") {
      const dayAppointments = shownAppointments.filter((appointment) => dayjs(appointment.startsAt).format(DAY_KEY_FORMAT) === dayKey);
      return visibleAgendas.map((agenda) => {
        const hours = workingHoursByKey.get(`${agenda.id}:${dayKey}`);
        const agendaAppointments = dayAppointments.filter((appointment) => appointment.agendaId === agenda.id);
        return {
          key: agenda.id,
          day: dayjs(dayKey),
          agendaId: agenda.id,
          appointments: agendaAppointments,
          ranges: hours ? hours.ranges : null,
          isBlocked: hours?.isBlocked ?? false,
          header: (
            <AgendaColumnHeader
              color={colorMap[agenda.id]!}
              name={agenda.name}
              description={describeAgenda(agenda)}
              count={agendaAppointments.filter((appointment) => appointment.status !== "CANCELLED").length}
            />
          ),
        };
      });
    }
    if (view === "week") {
      return period.dates.map((day) => {
        const key = day.format(DAY_KEY_FORMAT);
        const dayAppointments = shownAppointments.filter((appointment) => dayjs(appointment.startsAt).format(DAY_KEY_FORMAT) === key);
        const hoursList = visibleAgendas.map((agenda) => workingHoursByKey.get(`${agenda.id}:${key}`));
        const isLoaded = hoursList.length > 0 && hoursList.every(Boolean);
        const openHours = hoursList.filter((hours) => hours && !hours.isBlocked);
        return {
          key,
          day,
          appointments: dayAppointments,
          ranges: isLoaded ? openHours.flatMap((hours) => hours!.ranges) : null,
          isBlocked: isLoaded && openHours.length === 0 && hoursList.some((hours) => hours?.isBlocked),
          header: (
            <WeekColumnHeader
              day={day}
              count={dayAppointments.filter((appointment) => appointment.status !== "CANCELLED").length}
              onOpenDay={() => {
                setDate(day);
                setView("day");
              }}
              markers={
                <DayMarkers
                  day={day}
                  variableHolidays={variableHolidays}
                  birthdays={birthdaysByDay.get(key) ?? []}
                  discount={birthdayDiscount}
                  className="mt-1 w-full"
                />
              }
            />
          ),
        };
      });
    }
    return [];
  }, [view, isRoomDay, rooms, vocabulary.roomLabel, shownAppointments, visibleAgendas, workingHoursByKey, dayKey, colorMap, period.dates, variableHolidays, birthdaysByDay, birthdayDiscount, setDate, setView]);

  // ── Ações ─────────────────────────────────────────────────────────────────
  const toggleAgenda = (agendaId: string) =>
    setHiddenAgendaIds((current) => {
      const next = new Set(current);
      if (next.has(agendaId)) next.delete(agendaId);
      else next.add(agendaId);
      return next;
    });

  const copyLink = (agenda: AgendaSidebarAgenda) => {
    navigator.clipboard.writeText(`${bookingBaseUrl}/${agenda.slug}`);
    toast.success("Link copiado para a área de transferência", { position: "bottom-center" });
  };

  const changeView = (nextView: AgendaView) => {
    setView(nextView);
    setStatusFilter(null);
  };

  const mobileAgendaFilter = (
    <div>
      <p className="mb-2 text-xs font-medium text-muted-foreground">Agendas na tela</p>
      <div className="flex flex-wrap gap-1.5">
        {agendas.map((agenda) => (
          <FilterChip key={agenda.id} isActive={!hiddenAgendaIds.has(agenda.id)} onClick={() => toggleAgenda(agenda.id)}>
            <span className="size-2 rounded-full" style={{ backgroundColor: colorMap[agenda.id] }} />
            {agenda.name}
          </FilterChip>
        ))}
      </div>
    </div>
  );

  if (agendas.length === 0) {
    return (
      <>
        <Empty className="h-[calc(100dvh-10rem)] border border-dashed">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <CalendarIcon />
            </EmptyMedia>
            <EmptyTitle>Nenhuma agenda ainda</EmptyTitle>
            <EmptyDescription>Crie uma agenda para receber agendamentos pelo link, pelo WhatsApp ou pela equipe.</EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button onClick={() => setIsCreateAgendaOpen(true)}>Criar agenda</Button>
          </EmptyContent>
        </Empty>
        <CreateAgendaModal open={isCreateAgendaOpen} onOpenChange={setIsCreateAgendaOpen} />
      </>
    );
  }

  // Espera ler o que a pessoa tinha deixado aberto, para não piscar o dia de hoje antes.
  if (!isHydrated) return <SkeletonAgendaList />;

  const emptyGridMessage = onlyMine && visibleAgendas.length === 0
    ? "Você não é responsável por nenhuma agenda marcada."
    : "Marque uma agenda à esquerda para ver os horários.";
  const dayMarkers = view === "day" && (
    <DayMarkers
      day={dayjs(dayKey)}
      variableHolidays={variableHolidays}
      birthdays={birthdaysByDay.get(dayKey) ?? []}
      discount={birthdayDiscount}
      className="flex-row flex-wrap [&>*]:w-auto"
    />
  );

  const roomFiltersPanel = (
    <AgendaRoomFilters
      specialties={specialties}
      procedures={procedures}
      rooms={rooms}
      filters={roomFilters}
      onFiltersChange={setRoomFilters}
      dayGrouping={view === "day" ? dayGrouping : null}
      onDayGroupingChange={setDayGrouping}
      onManageRooms={() => setIsManageRoomsOpen(true)}
      vocabulary={vocabulary}
    />
  );
  const activeRoomFilterCount = Object.values(roomFilters).filter((value) => value !== ALL_FILTER_VALUE).length;

  return (
    <div className={cn("flex flex-col gap-3", isEmbedded ? "h-full min-h-0" : "h-[calc(100dvh-5.5rem)] min-h-[560px]")}>
      <AgendaToolbar
        view={view}
        onViewChange={changeView}
        date={date}
        onDateChange={setDate}
        search={search}
        onSearchChange={setSearch}
        meetingType={meetingType}
        onMeetingTypeChange={setMeetingType}
        onlyMine={onlyMine}
        onOnlyMineChange={setOnlyMine}
        mobileAgendaFilter={mobileAgendaFilter}
        extraFilters={roomFiltersPanel}
        extraFilterCount={activeRoomFilterCount}
        onOpenReschedule={() => setIsRescheduleOpen(true)}
        onCreate={() => setCreateAppointment({ startsAt: date, withTime: false })}
      />

      <div className="flex flex-wrap items-center gap-2">
        <AgendaSummary
          view={view}
          total={filteredAppointments.length}
          counts={statusCounts}
          statusFilter={statusFilter}
          onStatusFilterChange={setStatusFilter}
          isFetching={isFetching}
        />
        {dayMarkers}
        <div role="tablist" aria-label="Forma de ver" className="ml-auto flex items-center rounded-full border bg-card/40 p-0.5 max-sm:hidden">
          {([
            { mode: "grid", label: "Grade", icon: <LayoutGridIcon className="size-3.5" /> },
            { mode: "list", label: "Lista", icon: <ListIcon className="size-3.5" /> },
          ] as const).map((option) => (
            <button
              key={option.mode}
              type="button"
              role="tab"
              aria-selected={displayMode === option.mode}
              onClick={() => setDisplayMode(option.mode)}
              className={cn(
                "flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium transition",
                displayMode === option.mode ? "bg-foreground text-background" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {option.icon}
              {option.label}
            </button>
          ))}
        </div>
      </div>

      <div className="flex min-h-0 flex-1 gap-3">
        <AgendaSidebar
          agendas={agendas}
          colorMap={colorMap}
          hiddenAgendaIds={hiddenAgendaIds}
          countsByAgenda={countsByAgenda}
          onToggleAgenda={toggleAgenda}
          onCreateAgenda={() => setIsCreateAgendaOpen(true)}
          onCopyLink={copyLink}
          publicUrl={(agenda) => `${bookingBaseUrl}/${agenda.slug}`}
          onDuplicate={(agendaId) => duplicateAgenda.mutate({ agendaId })}
          onToggleActive={(agenda) => toggleActiveAgenda.mutate({ agendaId: agenda.id, isActive: !agenda.isActive })}
          onAskDelete={setAgendaToDelete}
          isOpen={isSidebarOpen}
          onOpenChange={setSidebarOpen}
          onReorder={(agendaIds) => activeOrganization?.id && setAgendaOrder(activeOrganization.id, agendaIds)}
        />

        <main className="flex min-w-0 flex-1 flex-col overflow-hidden rounded-xl border bg-card/30 max-lg:rounded-none max-lg:border-0 max-lg:bg-transparent">
          {displayMode === "list" && !isCompactScreen ? (
            <AgendaListTable
              appointments={shownAppointments}
              agendaColorMap={colorMap}
              specialistByAgenda={specialistByAgenda}
              roomLabel={vocabulary.roomLabel}
              onSelectAppointment={(appointment) => setViewAppointmentId(appointment.id)}
              agendaOptions={agendas.map((agenda) => ({ id: agenda.id, name: agenda.name }))}
              roomOptions={rooms.map((room) => ({ id: room.id, name: room.name }))}
              onOpenLead={(appointment) =>
                appointment.lead &&
                setLeadPanel({ leadId: appointment.lead.id, conversationId: appointment.lead.conversation?.id ?? "" })
              }
            />
          ) : view === "month" ? (
            <div className="flex min-h-0 flex-1 flex-col lg:pt-2">
              <AgendaMonthCalendar
                agendas={agendas}
                appointments={shownAppointments}
                isLoading={isFetching}
                embedded={{ cursor: date, onCursorChange: setDate }}
              />
            </div>
          ) : (
            <AgendaTimeGrid
              columns={columns}
              agendaColorMap={colorMap}
              columnMinWidth={
                view === "day" ? (isCompactScreen ? DAY_COLUMN_WIDTH_COMPACT : "200px") : isCompactScreen ? "44vw" : "110px"
              }
              showAgendaName={view === "week" || isRoomDay}
              roomLabel={vocabulary.roomLabel}
              onMoveAppointment={moveAppointment}
              onSelectAppointment={(appointment) => setViewAppointmentId(appointment.id)}
              onCreateAt={(startsAt, agendaId) => {
                if (startsAt.isBefore(dayjs(), "minute")) {
                  toast.info("Esse horário já passou. Escolha um horário a partir de agora.", { position: "bottom-center" });
                  return;
                }
                setCreateAppointment({ startsAt, agendaId, withTime: true });
              }}
              emptyMessage={emptyGridMessage}
              corner={
                <button
                  type="button"
                  onClick={() => changeView("month")}
                  title="Ver o mês"
                  aria-label="Ver o mês"
                  className="flex size-full items-center justify-center text-muted-foreground transition hover:bg-muted hover:text-foreground"
                >
                  <CalendarDaysIcon className="size-5" />
                </button>
              }
            />
          )}
        </main>
      </div>

      <Sheet open={leadPanel !== null} onOpenChange={(isOpen) => !isOpen && setLeadPanel(null)}>
        <SheetContent side="right" className="w-full p-0 sm:max-w-md [&>button.absolute]:hidden">
          <SheetTitle className="sr-only">Detalhes do Lead</SheetTitle>
          <SheetDescription className="sr-only">Dados, tags e módulos do lead do agendamento.</SheetDescription>
          {leadPanel && (
            <LeadSidebar
              leadId={leadPanel.leadId}
              conversationId={leadPanel.conversationId}
              onEmbeddedClose={() => setLeadPanel(null)}
            />
          )}
        </SheetContent>
      </Sheet>

      <AgendaQuickMenu appointments={upcomingAppointments} agendas={agendas} bookingBaseUrl={bookingBaseUrl} />

      <RescheduleListSheet
        open={isRescheduleOpen}
        onOpenChange={setIsRescheduleOpen}
        organizationName={activeOrganization?.name ?? "Agenda"}
        onSchedule={(item) => {
          setIsRescheduleOpen(false);
          const suggested = item.suggestedDate ? dayjs(item.suggestedDate) : null;
          setCreateAppointment({
            startsAt: suggested && suggested.isAfter(dayjs()) ? suggested : dayjs(),
            agendaId: item.agendaId,
            withTime: false,
            name: item.name,
            phone: item.phone ?? undefined,
          });
        }}
      />

      {createAppointment && (
        <CreateAppointmentModal
          key={`${createAppointment.startsAt.toISOString()}-${createAppointment.agendaId ?? "any"}`}
          open
          onClose={() => setCreateAppointment(null)}
          initialDate={createAppointment.startsAt.toDate()}
          initialAgendaId={createAppointment.agendaId}
          initialTime={createAppointment.withTime ? createAppointment.startsAt.format("HH:mm") : undefined}
          initialName={createAppointment.name}
          initialPhone={createAppointment.phone}
        />
      )}

      <ViewAppointment
        open={viewAppointmentId !== null}
        onOpenChange={(isOpen) => {
          if (!isOpen) setViewAppointmentId(null);
        }}
        appointmentId={viewAppointmentId ?? ""}
      />

      {agendaToDelete && (
        <DeleteAgendaModal
          open
          onOpenChange={(isOpen) => {
            if (!isOpen) setAgendaToDelete(null);
          }}
          onDelete={(agendaId) => {
            deleteAgenda.mutate({ agendaId });
            setAgendaToDelete(null);
          }}
          agendaId={agendaToDelete}
        />
      )}

      <CreateAgendaModal open={isCreateAgendaOpen} onOpenChange={setIsCreateAgendaOpen} />
      <ManageRoomsDialog open={isManageRoomsOpen} onOpenChange={setIsManageRoomsOpen} />
    </div>
  );
};

function AgendaColumnHeader({ color, name, description, count }: { color: string; name: string; description: string; count: number }) {
  return (
    <div className="flex items-center gap-2.5 px-3 py-2.5">
      <span className="h-8 w-1 shrink-0 rounded-full" style={{ backgroundColor: color }} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold">{name}</p>
        <p className="truncate text-[11px] text-muted-foreground">{description}</p>
      </div>
      <span className="shrink-0 text-[11px] tabular-nums text-muted-foreground">
        {count} agend.
      </span>
    </div>
  );
}

function WeekColumnHeader({
  day,
  count,
  onOpenDay,
  markers,
}: {
  day: Dayjs;
  count: number;
  onOpenDay: () => void;
  markers: React.ReactNode;
}) {
  const isToday = day.isSame(dayjs(), "day");
  return (
    <div className="flex flex-col items-center px-1.5 py-2">
      <button type="button" onClick={onOpenDay} className="flex flex-col items-center gap-0.5" title="Abrir o dia">
        <span className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{day.format("ddd")}</span>
        <span
          className={cn(
            "flex size-8 items-center justify-center rounded-full text-base font-semibold transition hover:bg-muted",
            isToday && "bg-foreground text-background hover:bg-foreground",
          )}
        >
          {day.date()}
        </span>
        <span className="text-[11px] text-muted-foreground">{count > 0 ? `${count} agend.` : "livre"}</span>
      </button>
      {markers}
    </div>
  );
}

export function SkeletonAgendaList() {
  return (
    <div className="flex h-[calc(100dvh-8rem)] min-h-[560px] flex-col gap-3">
      <Skeleton className="h-10 w-full" />
      <Skeleton className="h-8 w-2/3" />
      <div className="flex min-h-0 flex-1 gap-3">
        <Skeleton className="w-[264px] max-lg:hidden" />
        <Skeleton className="flex-1" />
      </div>
    </div>
  );
}

export const AgendaContainer = ({ children }: { children: React.ReactNode }) => {
  return <div className="h-full w-full px-4 py-3 lg:px-6 lg:py-4">{children}</div>;
};

