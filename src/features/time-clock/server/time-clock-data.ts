import "server-only";

import prisma from "@/lib/prisma";
import type { TimeClockProfile, TimeClockRule } from "@/generated/prisma/client";
import type { ComputeProfile, ComputeRule } from "../lib/compute-period";
import { DEFAULT_TIME_ZONE, IMPRECISE_LOCATION_METERS } from "../lib/constants";
import { addDaysToDateKey, localToUtc, toLocalParts } from "../lib/zoned-time";

// Leitura e conversão dos dados do Ponto para o cálculo (spec 0164).

type WeeklyProfileFields = Pick<
  TimeClockProfile,
  | "sundayMinutes"
  | "mondayMinutes"
  | "tuesdayMinutes"
  | "wednesdayMinutes"
  | "thursdayMinutes"
  | "fridayMinutes"
  | "saturdayMinutes"
>;

export function toWeeklyMinutes(profile: WeeklyProfileFields): number[] {
  return [
    profile.sundayMinutes,
    profile.mondayMinutes,
    profile.tuesdayMinutes,
    profile.wednesdayMinutes,
    profile.thursdayMinutes,
    profile.fridayMinutes,
    profile.saturdayMinutes,
  ];
}

export function fromWeeklyMinutes(weeklyMinutes: number[]): WeeklyProfileFields {
  return {
    sundayMinutes: weeklyMinutes[0],
    mondayMinutes: weeklyMinutes[1],
    tuesdayMinutes: weeklyMinutes[2],
    wednesdayMinutes: weeklyMinutes[3],
    thursdayMinutes: weeklyMinutes[4],
    fridayMinutes: weeklyMinutes[5],
    saturdayMinutes: weeklyMinutes[6],
  };
}

/** Jornada usada quando o colaborador saiu da empresa e o perfil foi junto (CA-11). */
export const FORMER_MEMBER_PROFILE: ComputeProfile = {
  timeZone: DEFAULT_TIME_ZONE,
  weeklyMinutes: [0, 480, 480, 480, 480, 480, 0],
};

export function toComputeProfile(profile: WeeklyProfileFields & Pick<TimeClockProfile, "timezone">): ComputeProfile {
  return { timeZone: profile.timezone || DEFAULT_TIME_ZONE, weeklyMinutes: toWeeklyMinutes(profile) };
}

export function toComputeRule(rule: TimeClockRule): ComputeRule {
  return {
    id: rule.id,
    name: rule.name,
    dayKind: rule.dayKind,
    startMinute: rule.startMinute,
    endMinute: rule.endMinute,
    unit: rule.unit,
    valueKind: rule.valueKind,
    percentBps: rule.percentBps,
    fixedCents: rule.fixedCents,
  };
}

/** Janela de busca com folga: o turno da noite anterior e a saída depois da meia-noite (CB-5). */
export function toPunchSearchWindow(fromDateKey: string, toDateKey: string, timeZone: string) {
  return {
    gte: localToUtc(addDaysToDateKey(fromDateKey, -1), 0, timeZone),
    lt: localToUtc(addDaysToDateKey(toDateKey, 2), 0, timeZone),
  };
}

export async function findMemberInOrganization(organizationId: string, memberId: string) {
  return prisma.member.findFirst({
    where: { id: memberId, organizationId },
    select: {
      id: true,
      userId: true,
      cargo: true,
      user: { select: { name: true } },
      timeClockProfile: true,
    },
  });
}

const localClockFormatters = new Map<string, Intl.DateTimeFormat>();

export function formatLocalClock(instant: Date, timeZone: string): string {
  let formatter = localClockFormatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("pt-BR", {
      timeZone,
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    });
    localClockFormatters.set(timeZone, formatter);
  }
  return formatter.format(instant);
}

export type PunchLocationStatus = "OK" | "IMPRECISE" | "MISSING";

export function toLocationStatus(punch: { latitude: number | null; accuracyMeters: number | null }): PunchLocationStatus {
  if (punch.latitude == null) return "MISSING";
  if (punch.accuracyMeters != null && punch.accuracyMeters > IMPRECISE_LOCATION_METERS) return "IMPRECISE";
  return "OK";
}

export interface PunchView {
  id: string;
  punchedAt: string;
  dateKey: string;
  clock: string;
  source: "APP" | "MANUAL";
  locationStatus: PunchLocationStatus;
  latitude: number | null;
  longitude: number | null;
  note: string | null;
  isVoided: boolean;
  voidReason: string | null;
  voidedAt: string | null;
}

type PunchRow = {
  id: string;
  punchedAt: Date;
  source: "APP" | "MANUAL";
  latitude: number | null;
  longitude: number | null;
  accuracyMeters: number | null;
  note: string | null;
  voidedAt: Date | null;
  voidReason: string | null;
};

/** `withCoordinates` só para quem gerencia: a posição de terceiros é dado sensível (RNF-3). */
export function toPunchView(punch: PunchRow, timeZone: string, withCoordinates: boolean): PunchView {
  return {
    id: punch.id,
    punchedAt: punch.punchedAt.toISOString(),
    dateKey: toLocalParts(punch.punchedAt, timeZone).dateKey,
    clock: formatLocalClock(punch.punchedAt, timeZone),
    source: punch.source,
    locationStatus: toLocationStatus(punch),
    latitude: withCoordinates ? punch.latitude : null,
    longitude: withCoordinates ? punch.longitude : null,
    note: punch.note,
    isVoided: punch.voidedAt != null,
    voidReason: punch.voidReason,
    voidedAt: punch.voidedAt?.toISOString() ?? null,
  };
}

export const PUNCH_VIEW_SELECT = {
  id: true,
  punchedAt: true,
  source: true,
  latitude: true,
  longitude: true,
  accuracyMeters: true,
  note: true,
  voidedAt: true,
  voidReason: true,
} as const;

/** `workDate` é `@db.Date`: o Prisma devolve meia-noite UTC daquele dia (spec 0196). */
export function dateKeyToWorkDate(dateKey: string): Date {
  return new Date(`${dateKey}T00:00:00.000Z`);
}

export function workDateToDateKey(workDate: Date): string {
  return workDate.toISOString().slice(0, 10);
}

export function workDateToDateKeyOrNull(workDate: Date | null): string | null {
  return workDate ? workDateToDateKey(workDate) : null;
}

export function todayDateKey(timeZone = DEFAULT_TIME_ZONE): string {
  return toLocalParts(new Date(), timeZone).dateKey;
}

/** Dias de férias marcados na escala, por colaborador, desde sempre (spec 0197, RF-5). */
export async function loadVacationDateKeysByMember(organizationId: string, memberId?: string) {
  const rows = await prisma.timeClockShift.findMany({
    where: { organizationId, kind: "VACATION", ...(memberId ? { memberId } : {}) },
    select: { memberId: true, workDate: true },
  });
  const dateKeysByMember = new Map<string, string[]>();
  for (const row of rows) {
    const dateKeys = dateKeysByMember.get(row.memberId) ?? [];
    dateKeys.push(workDateToDateKey(row.workDate));
    dateKeysByMember.set(row.memberId, dateKeys);
  }
  return dateKeysByMember;
}

export const SHIFT_SELECT = {
  memberId: true,
  workDate: true,
  kind: true,
  startMinute: true,
  endMinute: true,
  breakMinutes: true,
} as const;

type ShiftRow = {
  memberId: string;
  workDate: Date;
  kind: "WORK" | "OFF" | "VACATION";
  startMinute: number | null;
  endMinute: number | null;
  breakMinutes: number;
};

export function toScheduleShift(row: ShiftRow) {
  return {
    dateKey: workDateToDateKey(row.workDate),
    kind: row.kind,
    startMinute: row.startMinute,
    endMinute: row.endMinute,
    breakMinutes: row.breakMinutes,
  };
}

export function groupShiftsByMember(rows: ShiftRow[]) {
  const shiftsByMember = new Map<string, ReturnType<typeof toScheduleShift>[]>();
  for (const row of rows) {
    const memberShifts = shiftsByMember.get(row.memberId) ?? [];
    memberShifts.push(toScheduleShift(row));
    shiftsByMember.set(row.memberId, memberShifts);
  }
  return shiftsByMember;
}
