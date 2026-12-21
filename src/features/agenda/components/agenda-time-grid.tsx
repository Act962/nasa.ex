"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import dayjs, { type Dayjs } from "dayjs";
import { MonitorSmartphone, PersonStanding } from "lucide-react";
import { cn } from "@/lib/utils";
import type { AgendaAppointment } from "./agenda-month-calendar";
import { getAppointmentTitle, toSoftBackground } from "../lib/mobile-calendar-events";
import { layoutTimelineBlocks } from "../lib/timeline-layout";
import { APPOINTMENT_STATUS_META, isAppointmentStatusKey } from "../lib/appointment-status";
import { AGENDA_PALETTE } from "../lib/agenda-colors";

// Grade de horas da Agenda (spec 0184): no Dia, uma coluna por agenda; na Semana, uma coluna por dia.

const HOUR_HEIGHT_PX = 56;
const MIN_BLOCK_HEIGHT_PX = 22;
const DEFAULT_FIRST_HOUR = 8;
const DEFAULT_LAST_HOUR = 18;
const CREATE_STEP_MINUTES = 30;
const GUTTER_WIDTH_PX = 56;
const MINUTE_MS = 60_000;
const CLOSED_PATTERN =
  "repeating-linear-gradient(135deg, color-mix(in oklab, var(--foreground) 9%, transparent) 0 6px, transparent 6px 12px)";

export interface TimeRange {
  startTime: string;
  endTime: string;
}

export interface TimeGridColumn {
  key: string;
  day: Dayjs;
  header: ReactNode;
  /** Agenda da coluna (Dia). Na Semana fica vazio: a coluna junta as agendas marcadas. */
  agendaId?: string;
  appointments: AgendaAppointment[];
  /** Horário de atendimento do dia; `null` enquanto carrega (sem riscado). */
  ranges: TimeRange[] | null;
  isBlocked: boolean;
}

interface AgendaTimeGridProps {
  columns: TimeGridColumn[];
  agendaColorMap: Record<string, string>;
  /** Largura mínima de cada coluna (CSS), ex.: "200px" ou "85vw". */
  columnMinWidth: string;
  onSelectAppointment: (appointment: AgendaAppointment) => void;
  onCreateAt: (startsAt: Dayjs, agendaId?: string) => void;
  /** No Dia, a agenda aparece no nome do bloco só quando a coluna junta várias. */
  showAgendaName?: boolean;
  emptyMessage?: ReactNode;
}

const toMinutes = (time: string) => {
  const [hours = "0", minutes = "0"] = time.split(":");
  return Number(hours) * 60 + Number(minutes);
};

const minutesOfDay = (date: Dayjs) => date.hour() * 60 + date.minute();

function computeHourBounds(columns: TimeGridColumn[]) {
  let firstMinute = DEFAULT_FIRST_HOUR * 60;
  let lastMinute = DEFAULT_LAST_HOUR * 60;
  for (const column of columns) {
    for (const range of column.ranges ?? []) {
      firstMinute = Math.min(firstMinute, toMinutes(range.startTime));
      lastMinute = Math.max(lastMinute, toMinutes(range.endTime));
    }
    for (const appointment of column.appointments) {
      const startsAt = dayjs(appointment.startsAt);
      const endsAt = dayjs(appointment.endsAt);
      firstMinute = Math.min(firstMinute, minutesOfDay(startsAt));
      lastMinute = Math.max(lastMinute, endsAt.isSame(startsAt, "day") ? minutesOfDay(endsAt) : 24 * 60);
    }
  }
  return { firstHour: Math.max(0, Math.floor(firstMinute / 60)), lastHour: Math.min(24, Math.ceil(lastMinute / 60)) };
}

/** Trechos fora do atendimento, em minutos do dia, dentro da faixa exibida. */
function closedSegments(ranges: TimeRange[], firstMinute: number, lastMinute: number) {
  const openRanges = ranges
    .map((range) => ({ start: toMinutes(range.startTime), end: toMinutes(range.endTime) }))
    .filter((range) => range.end > range.start)
    .sort((first, second) => first.start - second.start);
  const segments: { start: number; end: number }[] = [];
  let cursor = firstMinute;
  for (const range of openRanges) {
    if (range.start > cursor) segments.push({ start: cursor, end: Math.min(range.start, lastMinute) });
    cursor = Math.max(cursor, range.end);
  }
  if (cursor < lastMinute) segments.push({ start: cursor, end: lastMinute });
  return segments.filter((segment) => segment.end > segment.start);
}

function useNowMinute() {
  const [now, setNow] = useState(() => dayjs());
  useEffect(() => {
    const timer = setInterval(() => setNow(dayjs()), MINUTE_MS);
    return () => clearInterval(timer);
  }, []);
  return now;
}

export function AgendaTimeGrid({
  columns,
  agendaColorMap,
  columnMinWidth,
  onSelectAppointment,
  onCreateAt,
  showAgendaName = false,
  emptyMessage,
}: AgendaTimeGridProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const now = useNowMinute();
  const { firstHour, lastHour } = useMemo(() => computeHourBounds(columns), [columns]);
  const firstMinute = firstHour * 60;
  const lastMinute = lastHour * 60;
  const hours = Array.from({ length: lastHour - firstHour }, (_, index) => firstHour + index);
  const bodyHeightPx = hours.length * HOUR_HEIGHT_PX;
  const toPx = (minute: number) => ((minute - firstMinute) / 60) * HOUR_HEIGHT_PX;
  const hasToday = columns.some((column) => column.day.isSame(now, "day"));
  const scrollKey = columns.map((column) => column.key).join("|");

  // Abre perto da hora atual (hoje) ou do primeiro agendamento.
  useEffect(() => {
    const container = scrollRef.current;
    if (!container) return;
    const firstAppointmentMinute = Math.min(
      ...columns.flatMap((column) => column.appointments.map((appointment) => minutesOfDay(dayjs(appointment.startsAt)))),
    );
    const targetMinute = hasToday ? minutesOfDay(dayjs()) - 60 : Number.isFinite(firstAppointmentMinute) ? firstAppointmentMinute - 30 : firstMinute;
    container.scrollTo({ top: Math.max(0, toPx(targetMinute)) });
    // Só ao trocar de dia ou de colunas: não pular enquanto a pessoa rola.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scrollKey]);

  const gridTemplateColumns = `${GUTTER_WIDTH_PX}px repeat(${Math.max(columns.length, 1)}, minmax(${columnMinWidth}, 1fr))`;

  return (
    <div
      ref={scrollRef}
      className="relative min-h-0 flex-1 overflow-auto overscroll-contain snap-x snap-mandatory lg:snap-none"
      style={{ scrollPaddingLeft: GUTTER_WIDTH_PX }}
    >
      <div className="grid min-w-full" style={{ gridTemplateColumns }}>
        {/* Cabeçalho fixo */}
        <div className="sticky left-0 top-0 z-30 border-b border-r bg-background" />
        {columns.map((column) => (
          <div key={`head-${column.key}`} className="sticky top-0 z-20 snap-start border-b border-r bg-background last:border-r-0">
            {column.header}
          </div>
        ))}

        {/* Horários */}
        <div className="sticky left-0 z-20 border-r bg-background" style={{ height: bodyHeightPx }}>
          {hours.map((hour, index) => (
            <div key={hour} className="relative" style={{ height: HOUR_HEIGHT_PX }}>
              <span className={cn("absolute right-2 text-[11px] tabular-nums text-muted-foreground", index === 0 ? "top-0.5" : "-top-2")}>
                {String(hour).padStart(2, "0")}:00
              </span>
            </div>
          ))}
        </div>

        {columns.length === 0 && (
          <div className="flex items-center justify-center p-8 text-sm text-muted-foreground" style={{ height: bodyHeightPx }}>
            {emptyMessage}
          </div>
        )}

        {columns.map((column) => {
          const segments = column.isBlocked
            ? [{ start: firstMinute, end: lastMinute }]
            : column.ranges
              ? closedSegments(column.ranges, firstMinute, lastMinute)
              : [];
          const isToday = column.day.isSame(now, "day");
          const positioned = layoutTimelineBlocks(column.appointments, (appointment) => {
            const startsAt = dayjs(appointment.startsAt);
            const endsAt = dayjs(appointment.endsAt);
            const topPx = toPx(minutesOfDay(startsAt));
            const endMinute = endsAt.isSame(startsAt, "day") ? minutesOfDay(endsAt) : lastMinute;
            return { topPx, bottomPx: Math.max(toPx(endMinute), topPx + MIN_BLOCK_HEIGHT_PX) };
          });

          return (
            <div
              key={`body-${column.key}`}
              role="presentation"
              className="relative cursor-copy border-r last:border-r-0"
              style={{
                height: bodyHeightPx,
                backgroundImage: `repeating-linear-gradient(to bottom, transparent 0, transparent ${HOUR_HEIGHT_PX - 1}px, var(--border) ${HOUR_HEIGHT_PX - 1}px, var(--border) ${HOUR_HEIGHT_PX}px)`,
              }}
              onClick={(event) => {
                if (event.target !== event.currentTarget && !(event.target as HTMLElement).dataset.closed) return;
                const offsetY = event.clientY - event.currentTarget.getBoundingClientRect().top;
                const minute = firstMinute + Math.floor(((offsetY / HOUR_HEIGHT_PX) * 60) / CREATE_STEP_MINUTES) * CREATE_STEP_MINUTES;
                onCreateAt(column.day.startOf("day").add(minute, "minute"), column.agendaId);
              }}
            >
              {segments.map((segment) => (
                <div
                  key={`${segment.start}-${segment.end}`}
                  data-closed="true"
                  className="absolute inset-x-0 bg-muted/25"
                  style={{
                    top: toPx(segment.start),
                    height: toPx(segment.end) - toPx(segment.start),
                    backgroundImage: CLOSED_PATTERN,
                  }}
                >
                  {toPx(segment.end) - toPx(segment.start) >= 24 && (
                    <span data-closed="true" className="pointer-events-none absolute left-2 top-1 text-[10px] text-muted-foreground">
                      {column.isBlocked ? "Dia bloqueado" : "Fora do expediente"}
                    </span>
                  )}
                </div>
              ))}

              {positioned.map(({ item: appointment, topPx, heightPx, lane, laneCount }) => {
                const color = agendaColorMap[appointment.agendaId] ?? AGENDA_PALETTE[0]!;
                const statusMeta = isAppointmentStatusKey(appointment.status) ? APPOINTMENT_STATUS_META[appointment.status] : null;
                const isInactive = appointment.status === "CANCELLED" || appointment.status === "NO_SHOW";
                const widthPercent = 100 / laneCount;
                const isCompact = heightPx < 40;
                const MeetingIcon = appointment.meetingType === "IN_PERSON" ? PersonStanding : MonitorSmartphone;
                const title = appointment.lead?.name ?? getAppointmentTitle(appointment);
                const timeRange = `${dayjs(appointment.startsAt).format("HH:mm")}–${dayjs(appointment.endsAt).format("HH:mm")}`;
                return (
                  <button
                    key={appointment.id}
                    type="button"
                    onClick={() => onSelectAppointment(appointment)}
                    title={`${timeRange} · ${title}${appointment.agenda?.name ? ` · ${appointment.agenda.name}` : ""}${statusMeta ? ` · ${statusMeta.label}` : ""}`}
                    className={cn(
                      "absolute z-10 flex flex-col overflow-hidden rounded-md border-l-[3px] px-2 py-1 text-left shadow-sm transition hover:z-20 hover:shadow-md",
                      isInactive && "opacity-50",
                    )}
                    style={{
                      top: topPx + 1,
                      height: heightPx - 2,
                      left: `calc(${lane * widthPercent}% + 3px)`,
                      width: `calc(${widthPercent}% - 6px)`,
                      backgroundColor: toSoftBackground(color),
                      borderLeftColor: color,
                    }}
                  >
                    <span className="flex min-w-0 items-center gap-1.5">
                      <span className={cn("truncate text-xs font-semibold text-foreground", appointment.status === "CANCELLED" && "line-through")}>
                        {title}
                      </span>
                      {statusMeta && !isCompact && laneCount === 1 && (
                        <span className={cn("ml-auto shrink-0 rounded-full px-1.5 py-px text-[10px] font-medium", statusMeta.badgeClass)}>
                          {statusMeta.label}
                        </span>
                      )}
                    </span>
                    <span className="flex min-w-0 items-center gap-1 text-[11px] text-muted-foreground">
                      <span className="tabular-nums">{timeRange}</span>
                      {!isCompact && <MeetingIcon className="size-3 shrink-0" />}
                      {!isCompact && showAgendaName && appointment.agenda?.name && (
                        <span className="truncate">· {appointment.agenda.name}</span>
                      )}
                    </span>
                  </button>
                );
              })}

              {isToday && minutesOfDay(now) >= firstMinute && minutesOfDay(now) <= lastMinute && (
                <div className="pointer-events-none absolute inset-x-0 z-20 h-0.5 bg-destructive" style={{ top: toPx(minutesOfDay(now)) }}>
                  <span className="absolute -left-1 -top-[3px] size-2 rounded-full bg-destructive" />
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
