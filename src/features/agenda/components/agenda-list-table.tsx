"use client";

import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import dayjs from "dayjs";
import { DndContext, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, arrayMove, horizontalListSortingStrategy, useSortable } from "@dnd-kit/sortable";
import { restrictToHorizontalAxis } from "@dnd-kit/modifiers";
import { CSS } from "@dnd-kit/utilities";
import {
  ArrowDownIcon,
  ArrowUpIcon,
  CalendarX2Icon,
  CheckIcon,
  ChevronDownIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  PinIcon,
  Columns3Icon,
  CopyIcon,
  FilterIcon,
  MessageCircleIcon,
  SearchIcon,
  XIcon,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { phoneMaskFull } from "@/utils/format-phone";
import { APPOINTMENT_STATUS_META, isAppointmentStatusKey } from "../lib/appointment-status";
import { useAgendaLayoutStore } from "../hooks/use-agenda-layout-store";
import { KanbanMinimap } from "@/features/trackings/components/kanban-minimap";
import { useHorizontalScrollMap } from "@/features/trackings/hooks/use-horizontal-scroll-map";
import {
  useCancelAppointment,
  useCompleteAppointment,
  useRescheduleAppointment,
  useSetAppointmentStatus,
} from "../hooks/use-agenda";
import { useSetAppointmentRoom } from "../hooks/use-agenda-rooms";
import { useAgendaListPinned, useSetMyAgendaListPinned, useSetOrgAgendaListPinned } from "../hooks/use-agenda-list-pinned";
import { AGENDA_LIST_MAX_PINNED_COLUMNS, type AgendaListColumnId } from "../lib/agenda-list-columns";
import type { AgendaAppointment } from "./agenda-month-calendar";

// Agenda em lista, como planilha: colunas que a pessoa escolhe, arrasta e redimensiona; busca e filtro por coluna.

export type ListAppointment = AgendaAppointment & {
  notes?: string | null;
  lead?: {
    id: string;
    name: string;
    email?: string | null;
    phone?: string | null;
    trackingId?: string | null;
    tracking?: { id: string; name: string } | null;
    conversation?: { id: string } | null;
    leadTags?: { tag: { id: string; name: string; color: string | null } }[];
  } | null;
  tracking?: { id: string; name: string } | null;
  user?: { id: string; name: string } | null;
};

type FilterKind = "text" | "values";

interface ColumnDef {
  id: string;
  label: string;
  defaultWidth: number;
  isDefaultVisible: boolean;
  /** Valores para buscar e filtrar. Em "values", pode haver vários (tags). */
  values: (appointment: ListAppointment) => string[];
  sortValue?: (appointment: ListAppointment) => string | number;
  filter: FilterKind | null;
  render: (appointment: ListAppointment) => React.ReactNode;
}

const MIN_COLUMN_WIDTH = 70;

function clientName(appointment: ListAppointment): string {
  return appointment.lead?.name || (appointment.title ?? "").replace(/^agendamento:\s*/i, "").trim() || "Sem nome";
}

function statusLabel(appointment: ListAppointment): string {
  return isAppointmentStatusKey(appointment.status) ? APPOINTMENT_STATUS_META[appointment.status].label : appointment.status;
}

interface AgendaListTableProps {
  appointments: ListAppointment[];
  agendaColorMap: Record<string, string>;
  /** Especialista de cada agenda (responsáveis, ou a especialidade). */
  specialistByAgenda: Record<string, string>;
  roomLabel: string;
  onSelectAppointment: (appointment: ListAppointment) => void;
  /** Agendas que o agendamento pode receber (coluna Agenda editável). */
  agendaOptions: { id: string; name: string }[];
  /** Salas da empresa (coluna Sala editável); vazio = coluna só de leitura. */
  roomOptions: { id: string; name: string }[];
  /** Cliente, tags, tracking e e-mail são do lead: abrem os detalhes do lead. */
  onOpenLead: (appointment: ListAppointment) => void;
}

const PAGE_SIZE_OPTIONS = [10, 25, 50, 100];

export function AgendaListTable({
  appointments,
  agendaColorMap,
  specialistByAgenda,
  roomLabel,
  onSelectAppointment,
  agendaOptions,
  roomOptions,
  onOpenLead,
}: AgendaListTableProps) {
  const columns = useMemo<ColumnDef[]>(() => {
    const specialistOf = (appointment: ListAppointment) => specialistByAgenda[appointment.agendaId] || appointment.user?.name || "";
    const trackingOf = (appointment: ListAppointment) => appointment.lead?.tracking?.name ?? appointment.tracking?.name ?? "";
    const typeOf = (appointment: ListAppointment) => (appointment.meetingType === "IN_PERSON" ? "Presencial" : "Online");
    return [
      {
        id: "startsAt", label: "Data e hora", defaultWidth: 190, isDefaultVisible: true, filter: null,
        values: (appointment) => [dayjs(appointment.startsAt).format("DD/MM/YYYY HH:mm")],
        sortValue: (appointment) => dayjs(appointment.startsAt).valueOf(),
        render: (appointment) => {
          const startsAt = dayjs(appointment.startsAt);
          return (
            <span className="tabular-nums">
              <span className="font-medium">{startsAt.format("DD/MM")}</span>
              <span className="ml-1.5 text-muted-foreground">
                {startsAt.format("ddd")} · {startsAt.format("HH:mm")}–{dayjs(appointment.endsAt).format("HH:mm")}
              </span>
            </span>
          );
        },
      },
      {
        id: "client", label: "Cliente", defaultWidth: 200, isDefaultVisible: true, filter: "text",
        values: (appointment) => [clientName(appointment)],
        render: (appointment) => (
          <LeadCellButton appointment={appointment} onOpenLead={onOpenLead} className="font-medium">
            {clientName(appointment)}
          </LeadCellButton>
        ),
      },
      {
        id: "phone", label: "Telefone", defaultWidth: 170, isDefaultVisible: true, filter: "text",
        values: (appointment) => [appointment.lead?.phone ?? ""],
        render: (appointment) => <PhoneCell appointment={appointment} />,
      },
      {
        id: "email", label: "E-mail", defaultWidth: 200, isDefaultVisible: false, filter: "text",
        values: (appointment) => [appointment.lead?.email ?? ""],
        render: (appointment) => (
          <LeadCellButton appointment={appointment} onOpenLead={onOpenLead} className="text-muted-foreground">
            {appointment.lead?.email || "—"}
          </LeadCellButton>
        ),
      },
      {
        id: "agenda", label: "Agenda", defaultWidth: 200, isDefaultVisible: true, filter: "values",
        values: (appointment) => [appointment.agenda?.name ?? ""],
        render: (appointment) => (
          <AgendaCell appointment={appointment} agendaOptions={agendaOptions} agendaColorMap={agendaColorMap} />
        ),
      },
      {
        id: "specialist", label: "Especialista", defaultWidth: 160, isDefaultVisible: true, filter: "values",
        values: (appointment) => [specialistOf(appointment)],
        render: (appointment) => <span className="text-muted-foreground">{specialistOf(appointment) || "—"}</span>,
      },
      {
        id: "tracking", label: "Tracking", defaultWidth: 160, isDefaultVisible: true, filter: "values",
        values: (appointment) => [trackingOf(appointment)],
        render: (appointment) => (
          <LeadCellButton appointment={appointment} onOpenLead={onOpenLead} className="text-muted-foreground">
            {trackingOf(appointment) || "—"}
          </LeadCellButton>
        ),
      },
      {
        id: "tags", label: "Tags do lead", defaultWidth: 200, isDefaultVisible: true, filter: "values",
        values: (appointment) => (appointment.lead?.leadTags ?? []).map((leadTag) => leadTag.tag.name),
        sortValue: (appointment) => (appointment.lead?.leadTags ?? []).map((leadTag) => leadTag.tag.name).join(", ").toLowerCase(),
        render: (appointment) => {
          const tags = appointment.lead?.leadTags ?? [];
          if (tags.length === 0)
            return (
              <LeadCellButton appointment={appointment} onOpenLead={onOpenLead} className="text-muted-foreground">
                —
              </LeadCellButton>
            );
          const shownTags = tags.slice(0, 2);
          return (
            <LeadCellButton
              appointment={appointment}
              onOpenLead={onOpenLead}
              className="flex min-w-0 items-center gap-1 overflow-hidden"
              title={tags.map(({ tag }) => tag.name).join(", ")}
            >
              {shownTags.map(({ tag }) => (
                <span
                  key={tag.id}
                  className="max-w-[9rem] shrink-0 truncate rounded-full px-2 py-0.5 text-[11px] font-medium text-white"
                  style={{ backgroundColor: tag.color ?? "#64748b" }}
                >
                  {tag.name}
                </span>
              ))}
              {tags.length > shownTags.length && (
                <span className="shrink-0 rounded-full bg-muted px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground">
                  +{tags.length - shownTags.length}
                </span>
              )}
            </LeadCellButton>
          );
        },
      },
      {
        id: "procedures", label: "Procedimentos", defaultWidth: 180, isDefaultVisible: false, filter: "values",
        values: (appointment) => (appointment.procedures ?? []).map((procedure) => procedure.tag.name),
        render: (appointment) => (
          <span className="text-muted-foreground">{(appointment.procedures ?? []).map((procedure) => procedure.tag.name).join(", ") || "—"}</span>
        ),
      },
      {
        id: "room", label: roomLabel, defaultWidth: 130, isDefaultVisible: false, filter: "values",
        values: (appointment) => [appointment.room?.name ?? ""],
        render: (appointment) => <RoomCell appointment={appointment} roomOptions={roomOptions} roomLabel={roomLabel} />,
      },
      {
        id: "type", label: "Tipo", defaultWidth: 110, isDefaultVisible: true, filter: "values",
        values: (appointment) => [typeOf(appointment)],
        render: (appointment) => <span className="text-muted-foreground">{typeOf(appointment)}</span>,
      },
      {
        id: "status", label: "Situação", defaultWidth: 140, isDefaultVisible: true, filter: "values",
        values: (appointment) => [statusLabel(appointment)],
        render: (appointment) => <StatusCell appointment={appointment} />,
      },
      {
        id: "notes", label: "Observações", defaultWidth: 240, isDefaultVisible: false, filter: "text",
        values: (appointment) => [appointment.notes ?? ""],
        render: (appointment) => <span className="text-muted-foreground">{appointment.notes || "—"}</span>,
      },
    ];
  }, [agendaColorMap, specialistByAgenda, roomLabel, agendaOptions, roomOptions, onOpenLead]);

  const storedOrder = useAgendaLayoutStore((state) => state.listColumnOrder);
  const storedHidden = useAgendaLayoutStore((state) => state.listHiddenColumns);
  const widths = useAgendaLayoutStore((state) => state.listColumnWidths);
  const setOrder = useAgendaLayoutStore((state) => state.setListColumnOrder);
  const setHidden = useAgendaLayoutStore((state) => state.setListHiddenColumns);
  const setWidth = useAgendaLayoutStore((state) => state.setListColumnWidth);
  const resetColumns = useAgendaLayoutStore((state) => state.resetListColumns);

  const orderedColumns = useMemo(() => {
    if (!storedOrder) return columns;
    const position = new Map(storedOrder.map((columnId, index) => [columnId, index]));
    return [...columns].sort((first, second) => (position.get(first.id) ?? Infinity) - (position.get(second.id) ?? Infinity));
  }, [columns, storedOrder]);
  const hiddenIds = useMemo(
    () => new Set(storedHidden ?? columns.filter((column) => !column.isDefaultVisible).map((column) => column.id)),
    [storedHidden, columns],
  );
  const { data: pinnedData } = useAgendaListPinned();
  const setMyPinned = useSetMyAgendaListPinned();
  const setOrgPinned = useSetOrgAgendaListPinned();
  const pinnedIds = pinnedData?.pinnedColumns ?? [];
  // Colunas fixas ficam à esquerda, na ordem em que foram fixadas; as outras rolam por baixo delas.
  const visibleColumns = [
    ...pinnedIds.flatMap((columnId) => orderedColumns.filter((column) => column.id === columnId && !hiddenIds.has(column.id))),
    ...orderedColumns.filter((column) => !hiddenIds.has(column.id) && !pinnedIds.includes(column.id)),
  ];
  const widthOf = (column: ColumnDef) => widths[column.id] ?? column.defaultWidth;
  const pinnedLeftById = new Map<string, number>();
  let pinnedWidth = 0;
  for (const column of visibleColumns) {
    if (!pinnedIds.includes(column.id)) break;
    pinnedLeftById.set(column.id, pinnedWidth);
    pinnedWidth += widthOf(column);
  }
  const lastPinnedId = [...pinnedLeftById.keys()].at(-1);
  const togglePin = (columnId: string) => {
    if (!pinnedData) return;
    const isPinned = pinnedIds.includes(columnId);
    // Coluna escondida não ocupa vaga: sem o título na tela, não daria para soltá-la.
    const shownPinnedIds = pinnedIds.filter((id) => !hiddenIds.has(id));
    if (!isPinned && shownPinnedIds.length >= AGENDA_LIST_MAX_PINNED_COLUMNS) {
      toast.error(`Dá para fixar até ${AGENDA_LIST_MAX_PINNED_COLUMNS} colunas. Solte uma antes.`);
      return;
    }
    const next = isPinned ? pinnedIds.filter((id) => id !== columnId) : [...shownPinnedIds, columnId];
    setMyPinned.mutate({ pinnedColumns: next as AgendaListColumnId[] });
  };
  const pinnedCellStyle = (columnId: string): React.CSSProperties | undefined => {
    const left = pinnedLeftById.get(columnId);
    return left === undefined ? undefined : { left };
  };
  const pinnedCellClass = (columnId: string) =>
    pinnedLeftById.has(columnId)
      ? cn("sticky z-10", columnId === lastPinnedId && "shadow-[6px_0_8px_-6px_rgb(0_0_0/0.18)]")
      : undefined;

  const [search, setSearch] = useState("");
  const [textFilters, setTextFilters] = useState<Record<string, string>>({});
  const [valueFilters, setValueFilters] = useState<Record<string, string[]>>({});
  const [sort, setSort] = useState<{ columnId: string; isAscending: boolean }>({ columnId: "startsAt", isAscending: true });

  const rows = useMemo(() => {
    const normalizedSearch = search.trim().toLowerCase();
    const filtered = appointments.filter((appointment) => {
      if (normalizedSearch && !columns.some((column) => column.values(appointment).some((value) => value.toLowerCase().includes(normalizedSearch)))) return false;
      for (const [columnId, text] of Object.entries(textFilters)) {
        const column = columns.find((candidate) => candidate.id === columnId);
        const needle = text.trim().toLowerCase();
        if (column && needle && !column.values(appointment).some((value) => value.toLowerCase().includes(needle))) return false;
      }
      for (const [columnId, selected] of Object.entries(valueFilters)) {
        const column = columns.find((candidate) => candidate.id === columnId);
        if (!column || selected.length === 0) continue;
        const values = column.values(appointment);
        const comparable = values.length === 0 ? [""] : values;
        if (!comparable.some((value) => selected.includes(value))) return false;
      }
      return true;
    });
    const column = columns.find((candidate) => candidate.id === sort.columnId) ?? columns[0];
    const sortValueOf = column.sortValue ?? ((appointment: ListAppointment) => (column.values(appointment)[0] ?? "").toLowerCase());
    return filtered.sort((first, second) => {
      const firstValue = sortValueOf(first);
      const secondValue = sortValueOf(second);
      const order = firstValue < secondValue ? -1 : firstValue > secondValue ? 1 : 0;
      return sort.isAscending ? order : -order;
    });
  }, [appointments, columns, search, textFilters, valueFilters, sort]);

  const pageSize = useAgendaLayoutStore((state) => state.listPageSize);
  const setPageSize = useAgendaLayoutStore((state) => state.setListPageSize);
  const [requestedPage, setRequestedPage] = useState(0);
  const pageCount = Math.max(1, Math.ceil(rows.length / pageSize));
  // Filtro, busca ou período novo podem deixar a página atual vazia: volta para a última que existe.
  const pageIndex = Math.min(requestedPage, pageCount - 1);
  const pageRows = rows.slice(pageIndex * pageSize, pageIndex * pageSize + pageSize);

  const activeFilterCount =
    Object.values(textFilters).filter((text) => text.trim()).length + Object.values(valueFilters).filter((selected) => selected.length > 0).length;
  const clearFilters = () => {
    setTextFilters({});
    setValueFilters({});
    setSearch("");
  };

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));
  const handleDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    const ids = orderedColumns.map((column) => column.id);
    setOrder(arrayMove(ids, ids.indexOf(String(active.id)), ids.indexOf(String(over.id))));
  };
  const toggleColumn = (columnId: string) => {
    const next = new Set(hiddenIds);
    if (next.has(columnId)) next.delete(columnId);
    else next.add(columnId);
    setHidden([...next]);
  };

  const tableWidth = visibleColumns.reduce((total, column) => total + (widths[column.id] ?? column.defaultWidth), 0);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-wrap items-center gap-2 border-b px-3 py-2">
        <div className="relative">
          <SearchIcon className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Buscar na lista" className="h-8 w-56 rounded-full pl-8 text-xs" />
        </div>
        {activeFilterCount > 0 && (
          <Button variant="ghost" size="sm" className="h-8 gap-1 rounded-full text-xs" onClick={clearFilters}>
            <XIcon className="size-3.5" />
            Limpar {activeFilterCount} {activeFilterCount === 1 ? "filtro" : "filtros"}
          </Button>
        )}
        <span className="ml-auto text-xs text-muted-foreground tabular-nums">
          {rows.length} de {appointments.length}
        </span>
        <Popover>
          <PopoverTrigger asChild>
            <Button variant="outline" size="sm" className="h-8 gap-1.5 rounded-full text-xs">
              <Columns3Icon className="size-3.5" />
              Colunas
            </Button>
          </PopoverTrigger>
          <PopoverContent align="end" className="w-60 p-2">
            <p className="px-2 pb-1.5 text-xs font-medium text-muted-foreground">Mostrar na lista</p>
            <div className="max-h-72 overflow-y-auto">
              {orderedColumns.map((column) => (
                <label key={column.id} className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-muted">
                  <Checkbox checked={!hiddenIds.has(column.id)} onCheckedChange={() => toggleColumn(column.id)} disabled={column.id === "startsAt"} />
                  {column.label}
                </label>
              ))}
            </div>
            <Button variant="ghost" size="sm" className="mt-1 h-8 w-full text-xs" onClick={resetColumns}>
              Voltar ao padrão
            </Button>
            <div className="mt-1 space-y-1 border-t pt-2">
              <p className="px-1 text-[11px] font-medium text-muted-foreground">
                Colunas fixas ({pinnedLeftById.size}/{AGENDA_LIST_MAX_PINNED_COLUMNS}) · use o alfinete no título
              </p>
              {pinnedData?.canSetOrgDefault && (
                <Button
                  variant="outline"
                  size="sm"
                  className="h-8 w-full text-xs"
                  disabled={setOrgPinned.isPending}
                  onClick={() =>
                    setOrgPinned.mutate(
                      { pinnedColumns: pinnedIds as AgendaListColumnId[] },
                      { onSuccess: () => toast.success("Colunas fixas viraram o padrão da empresa") },
                    )
                  }
                >
                  Definir como padrão da empresa
                </Button>
              )}
              {pinnedData?.isCustom && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-8 w-full text-xs"
                  onClick={() => setMyPinned.mutate({ pinnedColumns: null })}
                >
                  Voltar ao padrão da empresa
                </Button>
              )}
            </div>
          </PopoverContent>
        </Popover>
      </div>

      {appointments.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-2 py-16 text-sm text-muted-foreground">
          <CalendarX2Icon className="size-6" />
          Nenhum agendamento neste período.
        </div>
      ) : (
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd} modifiers={[restrictToHorizontalAxis]}>
        <HorizontalScrollFrame leftInset={pinnedWidth} minimapColumns={visibleColumns.map((column) => ({ id: column.id, color: null }))}>
          <table className="table-fixed border-collapse text-sm" style={{ width: tableWidth, minWidth: "100%" }}>
            <colgroup>
              {visibleColumns.map((column) => (
                <col key={column.id} style={{ width: widths[column.id] ?? column.defaultWidth }} />
              ))}
            </colgroup>
            <thead className="sticky top-0 z-10 bg-background">
                <SortableContext items={visibleColumns.map((column) => column.id)} strategy={horizontalListSortingStrategy}>
                  <tr className="border-b">
                    {visibleColumns.map((column) => (
                      <SortableHeader
                        key={column.id}
                        column={column}
                        isPinned={pinnedLeftById.has(column.id)}
                        onTogglePin={() => togglePin(column.id)}
                        pinnedStyle={pinnedCellStyle(column.id)}
                        pinnedClassName={pinnedCellClass(column.id)}
                        width={widths[column.id] ?? column.defaultWidth}
                        onResize={(width) => setWidth(column.id, width)}
                        sortDirection={sort.columnId === column.id ? (sort.isAscending ? "asc" : "desc") : null}
                        onSort={() =>
                          setSort((current) => ({ columnId: column.id, isAscending: current.columnId === column.id ? !current.isAscending : true }))
                        }
                        filterControl={
                          column.filter === "text" ? (
                            <TextFilter
                              value={textFilters[column.id] ?? ""}
                              onChange={(text) => setTextFilters((current) => ({ ...current, [column.id]: text }))}
                              label={column.label}
                            />
                          ) : column.filter === "values" ? (
                            <ValuesFilter
                              label={column.label}
                              options={distinctValues(appointments, column)}
                              selected={valueFilters[column.id] ?? []}
                              onChange={(selected) => setValueFilters((current) => ({ ...current, [column.id]: selected }))}
                            />
                          ) : null
                        }
                      />
                    ))}
                  </tr>
                </SortableContext>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={visibleColumns.length} className="py-12 text-center text-sm text-muted-foreground">
                    Nenhum agendamento com esses filtros.
                  </td>
                </tr>
              ) : (
                pageRows.map((appointment) => (
                  <tr key={appointment.id} onClick={() => onSelectAppointment(appointment)} className="group cursor-pointer border-b transition-colors hover:bg-muted/50">
                    {visibleColumns.map((column) => (
                      <td
                        key={column.id}
                        style={pinnedCellStyle(column.id)}
                        className={cn(
                          "truncate px-3 py-2.5 align-middle",
                          pinnedCellClass(column.id),
                          pinnedLeftById.has(column.id) && "bg-background group-hover:bg-[color-mix(in_oklab,var(--muted)_50%,var(--background))]",
                        )}
                      >
                        {column.render(appointment)}
                      </td>
                    ))}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </HorizontalScrollFrame>
        </DndContext>
      )}
      {rows.length > 0 && (
        <div className="grid shrink-0 grid-cols-[1fr_auto_1fr] items-center gap-2 border-t px-3 py-2 text-xs text-muted-foreground">
          <div className="flex items-center gap-2">
            <span>Por página</span>
            <Select
              value={String(pageSize)}
              onValueChange={(value) => {
                setPageSize(Number(value));
                setRequestedPage(0);
              }}
            >
              <SelectTrigger size="sm" className="h-7 w-[4.5rem] text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {PAGE_SIZE_OPTIONS.map((option) => (
                  <SelectItem key={option} value={String(option)} className="text-xs">
                    {option}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="icon"
              className="size-7 rounded-full"
              disabled={pageIndex === 0}
              onClick={() => setRequestedPage(pageIndex - 1)}
              aria-label="Página anterior"
            >
              <ChevronLeftIcon className="size-4" />
            </Button>
            <span className="tabular-nums">
              {pageIndex + 1} / {pageCount}
            </span>
            <Button
              variant="outline"
              size="icon"
              className="size-7 rounded-full"
              disabled={pageIndex >= pageCount - 1}
              onClick={() => setRequestedPage(pageIndex + 1)}
              aria-label="Próxima página"
            >
              <ChevronRightIcon className="size-4" />
            </Button>
          </div>
          <span aria-hidden />
        </div>
      )}
    </div>
  );
}

function distinctValues(appointments: ListAppointment[], column: ColumnDef): string[] {
  const values = new Set<string>();
  for (const appointment of appointments) {
    const current = column.values(appointment);
    if (current.length === 0) values.add("");
    for (const value of current) values.add(value);
  }
  return [...values].sort((first, second) => first.localeCompare(second, "pt-BR"));
}

function SortableHeader({
  column,
  isPinned,
  onTogglePin,
  pinnedStyle,
  pinnedClassName,
  width,
  onResize,
  sortDirection,
  onSort,
  filterControl,
}: {
  column: ColumnDef;
  isPinned: boolean;
  onTogglePin: () => void;
  pinnedStyle?: React.CSSProperties;
  pinnedClassName?: string;
  width: number;
  onResize: (width: number) => void;
  sortDirection: "asc" | "desc" | null;
  onSort: () => void;
  filterControl: React.ReactNode;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: column.id });
  const resizeStartRef = useRef<{ pointerX: number; width: number } | null>(null);
  const startResize = (event: React.PointerEvent) => {
    event.stopPropagation();
    event.preventDefault();
    resizeStartRef.current = { pointerX: event.clientX, width };
    const onMove = (moveEvent: PointerEvent) => {
      const start = resizeStartRef.current;
      if (!start) return;
      onResize(Math.max(MIN_COLUMN_WIDTH, Math.round(start.width + moveEvent.clientX - start.pointerX)));
    };
    const onUp = () => {
      resizeStartRef.current = null;
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };
  return (
    <th
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition, ...pinnedStyle }}
      className={cn(
        "group relative select-none px-3 py-2 text-left text-xs font-medium text-muted-foreground",
        pinnedClassName && cn(pinnedClassName, "z-20 bg-background"),
        isDragging && "z-30 bg-muted shadow-md",
      )}
    >
      <div className="flex items-center gap-1">
        <button
          type="button"
          {...attributes}
          {...listeners}
          onClick={onSort}
          title="Clique para ordenar · arraste para mudar de lugar"
          className="flex min-w-0 cursor-grab items-center gap-1 hover:text-foreground active:cursor-grabbing"
        >
          <span className="truncate">{column.label}</span>
          {sortDirection === "asc" && <ArrowUpIcon className="size-3 shrink-0" />}
          {sortDirection === "desc" && <ArrowDownIcon className="size-3 shrink-0" />}
        </button>
        {filterControl}
        <button
          type="button"
          onClick={onTogglePin}
          title={isPinned ? "Soltar esta coluna" : "Fixar esta coluna"}
          aria-label={isPinned ? `Soltar a coluna ${column.label}` : `Fixar a coluna ${column.label}`}
          className={cn(
            "ml-auto shrink-0 rounded p-0.5 transition-opacity hover:text-foreground",
            isPinned ? "text-primary opacity-100" : "opacity-0 group-hover:opacity-100 focus-visible:opacity-100",
          )}
        >
          {isPinned ? <PinIcon className="size-3.5 fill-current" /> : <PinIcon className="size-3.5" />}
        </button>
      </div>
      <span
        role="separator"
        aria-orientation="vertical"
        aria-label={`Mudar a largura de ${column.label}`}
        onPointerDown={startResize}
        className="absolute bottom-1 right-0 top-1 w-2 cursor-col-resize rounded-full transition-colors group-hover:bg-border hover:bg-primary/40"
      />
    </th>
  );
}

function TextFilter({ value, onChange, label }: { value: string; onChange: (value: string) => void; label: string }) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={`Buscar em ${label}`}
          className={cn("shrink-0 rounded p-0.5 hover:bg-muted hover:text-foreground", value.trim() ? "text-primary" : "opacity-60 group-hover:opacity-100")}
        >
          <SearchIcon className="size-3" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-56 p-2">
        <Input autoFocus value={value} onChange={(event) => onChange(event.target.value)} placeholder={`Buscar em ${label.toLowerCase()}`} className="h-8 text-xs" />
      </PopoverContent>
    </Popover>
  );
}

function ValuesFilter({
  label,
  options,
  selected,
  onChange,
}: {
  label: string;
  options: string[];
  selected: string[];
  onChange: (selected: string[]) => void;
}) {
  const toggle = (option: string) => onChange(selected.includes(option) ? selected.filter((value) => value !== option) : [...selected, option]);
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={`Filtrar ${label}`}
          className={cn("shrink-0 rounded p-0.5 hover:bg-muted hover:text-foreground", selected.length > 0 ? "text-primary" : "opacity-60 group-hover:opacity-100")}
        >
          <FilterIcon className="size-3" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-60 p-2">
        <p className="px-2 pb-1.5 text-xs font-medium text-muted-foreground">Filtrar {label.toLowerCase()}</p>
        <div className="max-h-64 overflow-y-auto">
          {options.map((option) => (
            <label key={option || "__empty__"} className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-muted">
              <Checkbox checked={selected.includes(option)} onCheckedChange={() => toggle(option)} />
              <span className="truncate">{option || "(vazio)"}</span>
            </label>
          ))}
        </div>
        {selected.length > 0 && (
          <Button variant="ghost" size="sm" className="mt-1 h-8 w-full text-xs" onClick={() => onChange([])}>
            Limpar
          </Button>
        )}
      </PopoverContent>
    </Popover>
  );
}

function PhoneCell({ appointment }: { appointment: ListAppointment }) {
  const phone = appointment.lead?.phone;
  if (!phone) return <span className="text-muted-foreground">—</span>;
  const conversationId = appointment.lead?.conversation?.id;
  const trackingId = appointment.lead?.trackingId;
  const chatHref = conversationId ? `/tracking-chat/${conversationId}?${trackingId ? `trackingId=${trackingId}&` : ""}pin=1` : null;
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          onClick={(event) => event.stopPropagation()}
          className="tabular-nums text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
        >
          {phoneMaskFull(phone)}
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-56 space-y-1.5 p-2" onClick={(event) => event.stopPropagation()}>
        {chatHref ? (
          <Button asChild size="sm" className="h-8 w-full gap-1.5">
            <Link href={chatHref}>
              <MessageCircleIcon className="size-3.5" />
              Abrir chat
            </Link>
          </Button>
        ) : (
          <p className="px-1 text-xs text-muted-foreground">Esse lead ainda não tem conversa no chat.</p>
        )}
        <Button
          variant="outline"
          size="sm"
          className="h-8 w-full gap-1.5"
          onClick={() => {
            void navigator.clipboard.writeText(phone);
            toast.success("Telefone copiado");
          }}
        >
          <CopyIcon className="size-3.5" />
          Copiar telefone
        </Button>
      </PopoverContent>
    </Popover>
  );
}

function stopRowClick(event: React.SyntheticEvent) {
  event.stopPropagation();
}

function LeadCellButton({
  appointment,
  onOpenLead,
  className,
  title,
  children,
}: {
  appointment: ListAppointment;
  onOpenLead: (appointment: ListAppointment) => void;
  className?: string;
  title?: string;
  children: React.ReactNode;
}) {
  if (!appointment.lead) return <span className={className}>{children}</span>;
  return (
    <button
      type="button"
      title={title ?? "Abrir detalhes do lead"}
      onClick={(event) => {
        event.stopPropagation();
        onOpenLead(appointment);
      }}
      className={cn("max-w-full truncate text-left underline-offset-2 hover:underline", className)}
    >
      {children}
    </button>
  );
}

function AgendaCell({
  appointment,
  agendaOptions,
  agendaColorMap,
}: {
  appointment: ListAppointment;
  agendaOptions: { id: string; name: string }[];
  agendaColorMap: Record<string, string>;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const reschedule = useRescheduleAppointment();
  const isLocked = appointment.status === "CANCELLED" || appointment.status === "DONE";
  const label = (
    <span className="flex min-w-0 items-center gap-2">
      <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: agendaColorMap[appointment.agendaId] }} />
      <span className="truncate">{appointment.agenda?.name ?? "—"}</span>
    </span>
  );
  if (isLocked) return label;

  const moveTo = (agendaId: string) => {
    if (agendaId === appointment.agendaId) return setIsOpen(false);
    reschedule.mutate(
      {
        appointmentId: appointment.id,
        startsAt: dayjs(appointment.startsAt).toISOString(),
        endsAt: dayjs(appointment.endsAt).toISOString(),
        agendaId,
      },
      {
        onSuccess: () => {
          toast.success("Agenda do agendamento alterada");
          setIsOpen(false);
        },
      },
    );
  };

  return (
    <Popover open={isOpen} onOpenChange={setIsOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          onClick={stopRowClick}
          className="group flex max-w-full min-w-0 items-center gap-1 rounded-md px-1 -mx-1 hover:bg-muted"
          title="Trocar a agenda"
        >
          {label}
          <ChevronDownIcon className="size-3.5 shrink-0 text-muted-foreground opacity-0 group-hover:opacity-100" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-60 p-1" onClick={stopRowClick}>
        <p className="px-2 py-1.5 text-xs font-medium text-muted-foreground">Passar para a agenda</p>
        {agendaOptions.map((agenda) => (
          <button
            key={agenda.id}
            type="button"
            disabled={reschedule.isPending}
            onClick={() => moveTo(agenda.id)}
            className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-muted disabled:opacity-50"
          >
            <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: agendaColorMap[agenda.id] }} />
            <span className="min-w-0 flex-1 truncate">{agenda.name}</span>
            {agenda.id === appointment.agendaId && <CheckIcon className="size-3.5 text-primary" />}
          </button>
        ))}
        <p className="px-2 pt-1.5 pb-1 text-[11px] text-muted-foreground">Mantém o dia e o horário. Não troca se a outra agenda já estiver ocupada.</p>
      </PopoverContent>
    </Popover>
  );
}

type StatusAction = "CONFIRMED" | "NO_SHOW" | "DONE" | "CANCELLED";

function StatusCell({ appointment }: { appointment: ListAppointment }) {
  const [isOpen, setIsOpen] = useState(false);
  const [pendingConfirmation, setPendingConfirmation] = useState<"DONE" | "CANCELLED" | null>(null);
  const setStatus = useSetAppointmentStatus();
  const complete = useCompleteAppointment();
  const cancel = useCancelAppointment();
  const isBusy = setStatus.isPending || complete.isPending || cancel.isPending;
  const meta = isAppointmentStatusKey(appointment.status) ? APPOINTMENT_STATUS_META[appointment.status] : null;
  const label = (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-xs">
      {meta && <span className={cn("size-2 rounded-full", meta.dotClass)} />}
      {statusLabel(appointment)}
    </span>
  );
  if (appointment.status === "CANCELLED" || appointment.status === "DONE") return label;

  const close = () => {
    setIsOpen(false);
    setPendingConfirmation(null);
  };
  const run = (action: StatusAction) => {
    if (action === "CONFIRMED" || action === "NO_SHOW") {
      setStatus.mutate({ appointmentId: appointment.id, status: action }, { onSuccess: close });
      return;
    }
    // Concluir e cancelar disparam avisos ao cliente: pedem um segundo toque.
    if (pendingConfirmation !== action) return setPendingConfirmation(action);
    if (action === "DONE") complete.mutate({ appointmentId: appointment.id }, { onSuccess: close });
    else cancel.mutate({ appointmentId: appointment.id }, { onSuccess: close });
  };

  const options: { action: StatusAction; label: string; isHidden?: boolean }[] = [
    { action: "CONFIRMED", label: "Confirmar", isHidden: appointment.status !== "PENDING" },
    { action: "DONE", label: "Concluir" },
    { action: "NO_SHOW", label: "Faltou", isHidden: appointment.status === "NO_SHOW" },
    { action: "CANCELLED", label: "Cancelar" },
  ];

  return (
    <Popover open={isOpen} onOpenChange={(nextOpen) => (nextOpen ? setIsOpen(true) : close())}>
      <PopoverTrigger asChild>
        <button
          type="button"
          onClick={stopRowClick}
          className="group inline-flex items-center gap-1 rounded-md px-1 -mx-1 hover:bg-muted"
          title="Mudar a situação"
        >
          {label}
          <ChevronDownIcon className="size-3.5 text-muted-foreground opacity-0 group-hover:opacity-100" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-52 p-1" onClick={stopRowClick}>
        {options
          .filter((option) => !option.isHidden)
          .map((option) => {
            const isAsking = pendingConfirmation === option.action;
            return (
              <button
                key={option.action}
                type="button"
                disabled={isBusy}
                onClick={() => run(option.action)}
                className={cn(
                  "flex w-full items-center rounded-md px-2 py-1.5 text-left text-sm hover:bg-muted disabled:opacity-50",
                  isAsking && option.action === "CANCELLED" && "bg-destructive/10 text-destructive hover:bg-destructive/15",
                  isAsking && option.action === "DONE" && "bg-primary/10 text-primary hover:bg-primary/15",
                )}
              >
                {isAsking ? `Toque de novo para ${option.label.toLowerCase()}` : option.label}
              </button>
            );
          })}
      </PopoverContent>
    </Popover>
  );
}

function RoomCell({
  appointment,
  roomOptions,
  roomLabel,
}: {
  appointment: ListAppointment;
  roomOptions: { id: string; name: string }[];
  roomLabel: string;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const setRoom = useSetAppointmentRoom();
  const currentRoomId = appointment.room?.id ?? null;
  const label = <span className="truncate text-muted-foreground">{appointment.room?.name ?? "—"}</span>;
  if (roomOptions.length === 0 || appointment.status === "CANCELLED" || appointment.status === "DONE") return label;

  const moveTo = (roomId: string | null) => {
    if (roomId === currentRoomId) return setIsOpen(false);
    setRoom.mutate(
      { appointmentId: appointment.id, roomId },
      {
        onSuccess: () => {
          toast.success(roomId ? `${roomLabel} alterada` : `${roomLabel} removida`);
          setIsOpen(false);
        },
      },
    );
  };

  return (
    <Popover open={isOpen} onOpenChange={setIsOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          onClick={stopRowClick}
          className="group flex max-w-full min-w-0 items-center gap-1 rounded-md px-1 -mx-1 hover:bg-muted"
          title={`Trocar a ${roomLabel.toLowerCase()}`}
        >
          {label}
          <ChevronDownIcon className="size-3.5 shrink-0 text-muted-foreground opacity-0 group-hover:opacity-100" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-56 p-1" onClick={stopRowClick}>
        <p className="px-2 py-1.5 text-xs font-medium text-muted-foreground">Escolher {roomLabel.toLowerCase()}</p>
        {[{ id: null, name: `Sem ${roomLabel.toLowerCase()}` }, ...roomOptions].map((room) => (
          <button
            key={room.id ?? "none"}
            type="button"
            disabled={setRoom.isPending}
            onClick={() => moveTo(room.id)}
            className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-muted disabled:opacity-50"
          >
            <span className={cn("min-w-0 flex-1 truncate", room.id === null && "text-muted-foreground")}>{room.name}</span>
            {room.id === currentRoomId && <CheckIcon className="size-3.5 text-primary" />}
          </button>
        ))}
        <p className="px-2 pt-1.5 pb-1 text-[11px] text-muted-foreground">Não troca se a {roomLabel.toLowerCase()} já estiver ocupada nesse horário.</p>
      </PopoverContent>
    </Popover>
  );
}

// Área que rola para os lados: sombra leve nas bordas com colunas escondidas e o minimapa do Tracking.
function HorizontalScrollFrame({
  leftInset,
  minimapColumns,
  children,
}: {
  /** Largura das colunas fixas: a sombra da esquerda começa depois delas. */
  leftInset: number;
  minimapColumns: { id: string; color: string | null }[];
  children: React.ReactNode;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const { hasOverflow, scrollRatio } = useHorizontalScrollMap(scrollRef);
  const hasHiddenLeft = hasOverflow && scrollRatio > 0.01;
  const hasHiddenRight = hasOverflow && scrollRatio < 0.99;
  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <div
        aria-hidden
        style={{ left: leftInset }}
        className={cn(
          "pointer-events-none absolute inset-y-0 z-20 w-10 bg-gradient-to-r from-foreground/10 to-transparent transition-opacity duration-200",
          hasHiddenLeft ? "opacity-100" : "opacity-0",
        )}
      />
      <div
        aria-hidden
        className={cn(
          "pointer-events-none absolute inset-y-0 right-0 z-20 w-10 bg-gradient-to-l from-foreground/10 to-transparent transition-opacity duration-200",
          hasHiddenRight ? "opacity-100" : "opacity-0",
        )}
      />
      <div ref={scrollRef} className="min-h-0 flex-1 overflow-auto">
        {children}
      </div>
      <KanbanMinimap scrollRef={scrollRef} columns={minimapColumns} />
    </div>
  );
}
