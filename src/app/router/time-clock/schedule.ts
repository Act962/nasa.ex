import { getPositionLabel } from "@/features/company/constants";
import { isNationalHoliday } from "@/features/public-calendar/utils/holidays";
import { computePeriod } from "@/features/time-clock/lib/compute-period";
import { DEFAULT_TIME_ZONE, MINUTES_PER_DAY } from "@/features/time-clock/lib/constants";
import {
  buildPatternShifts,
  checkScheduleAgainstLaw,
  mondayOfDateKey,
  shiftWorkMinutes,
  validateWorkShift,
  type ScheduleShift,
} from "@/features/time-clock/lib/schedule";
import {
  addDaysToDateKey,
  monthRange,
  shiftMonthKey,
  weekdayOfDateKey,
} from "@/features/time-clock/lib/zoned-time";
import {
  dateKeyToWorkDate,
  findMemberInOrganization,
  groupShiftsByMember,
  loadVacationDateKeysByMember,
  SHIFT_SELECT,
  toComputeProfile,
  toComputeRule,
  toPunchSearchWindow,
  toScheduleShift,
  todayDateKey,
  workDateToDateKeyOrNull,
} from "@/features/time-clock/server/time-clock-data";
import { summarizeVacations } from "@/features/time-clock/lib/labor-risks";
import prisma from "@/lib/prisma";
import z from "zod";
import { timeClockManagerProcedure, timeClockProcedure } from "./procedure";

// Escala de trabalho (spec 0196): calendário da equipe, dia a dia, gerador 5x2,
// a escala do próprio colaborador e a ficha com os últimos meses. Sem Inngest (RNF-3).

const monthKeySchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);
const dateKeySchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const minuteSchema = z.number().int().min(0).max(MINUTES_PER_DAY - 1);
const breakSchema = z.number().int().min(0).max(MINUTES_PER_DAY - 1);
const MY_SCHEDULE_DAYS = 14;
const HISTORY_MONTHS = 6;
const MAX_GENERATE_MEMBERS = 200;

function sundayOfDateKey(dateKey: string) {
  return addDaysToDateKey(mondayOfDateKey(dateKey), 6);
}

/** Membros ativos no ponto e que pertencem à empresa da sessão (RNF-1). */
async function findActiveMemberIds(organizationId: string, memberIds: string[]) {
  const profiles = await prisma.timeClockProfile.findMany({
    where: { organizationId, isActive: true, memberId: { in: memberIds }, member: { organizationId } },
    select: { memberId: true },
  });
  return profiles.map((profile) => profile.memberId);
}

export const listSchedule = timeClockManagerProcedure
  .route({ method: "GET", path: "/time-clock/schedule", summary: "Escala do mês da equipe" })
  .input(z.object({ monthKey: monthKeySchema }))
  .handler(async ({ input, context }) => {
    const { fromDateKey, toDateKey } = monthRange(input.monthKey);
    // Semanas inteiras nas pontas do mês, para os avisos semanais (CB-9).
    const rangeFrom = mondayOfDateKey(fromDateKey);
    const rangeTo = sundayOfDateKey(toDateKey);

    const [profiles, shiftRows] = await Promise.all([
      prisma.timeClockProfile.findMany({
        where: { organizationId: context.organizationId, isActive: true },
        select: {
          memberId: true,
          sundayMinutes: true,
          mondayMinutes: true,
          tuesdayMinutes: true,
          wednesdayMinutes: true,
          thursdayMinutes: true,
          fridayMinutes: true,
          saturdayMinutes: true,
          timezone: true,
          member: { select: { cargo: true, user: { select: { name: true, image: true } } } },
        },
      }),
      prisma.timeClockShift.findMany({
        where: {
          organizationId: context.organizationId,
          workDate: { gte: dateKeyToWorkDate(rangeFrom), lte: dateKeyToWorkDate(rangeTo) },
        },
        select: SHIFT_SELECT,
      }),
    ]);
    const shiftsByMember = groupShiftsByMember(shiftRows);

    const holidays: string[] = [];
    for (let dateKey = fromDateKey; dateKey <= toDateKey; dateKey = addDaysToDateKey(dateKey, 1)) {
      if (isNationalHoliday(dateKey)) holidays.push(dateKey);
    }

    return {
      monthKey: input.monthKey,
      fromDateKey,
      toDateKey,
      holidays,
      members: profiles
        .map((profile) => {
          const shifts = shiftsByMember.get(profile.memberId) ?? [];
          return {
            memberId: profile.memberId,
            name: profile.member.user.name,
            image: profile.member.user.image,
            cargo: getPositionLabel(profile.member.cargo),
            weeklyMinutes: toComputeProfile(profile).weeklyMinutes,
            shifts: shifts.filter((shift) => shift.dateKey >= fromDateKey && shift.dateKey <= toDateKey),
            warnings: checkScheduleAgainstLaw(shifts).filter(
              (warning) => warning.dateKey >= rangeFrom && warning.dateKey <= toDateKey,
            ),
          };
        })
        .sort((first, second) => first.name.localeCompare(second.name)),
    };
  });

export const saveShift = timeClockManagerProcedure
  .route({ method: "POST", path: "/time-clock/schedule/shift", summary: "Salva um dia da escala" })
  .input(
    z.discriminatedUnion("kind", [
      z.object({
        kind: z.literal("WORK"),
        memberId: z.string().min(1),
        dateKey: dateKeySchema,
        startMinute: minuteSchema,
        endMinute: minuteSchema,
        breakMinutes: breakSchema,
      }),
      z.object({ kind: z.literal("OFF"), memberId: z.string().min(1), dateKey: dateKeySchema }),
      z.object({ kind: z.literal("VACATION"), memberId: z.string().min(1), dateKey: dateKeySchema }),
    ]),
  )
  .handler(async ({ input, context, errors }) => {
    const member = await findMemberInOrganization(context.organizationId, input.memberId);
    if (!member?.timeClockProfile) throw errors.NOT_FOUND({ message: "Colaborador não encontrado no ponto desta empresa." });

    const times =
      input.kind === "WORK"
        ? { startMinute: input.startMinute, endMinute: input.endMinute, breakMinutes: input.breakMinutes }
        : { startMinute: null, endMinute: null, breakMinutes: 0 };
    if (input.kind === "WORK") {
      const validationError = validateWorkShift(input.startMinute, input.endMinute, input.breakMinutes);
      if (validationError) throw errors.BAD_REQUEST({ message: validationError });
    }

    const workDate = dateKeyToWorkDate(input.dateKey);
    await prisma.timeClockShift.upsert({
      where: { memberId_workDate: { memberId: member.id, workDate } },
      create: {
        organizationId: context.organizationId,
        memberId: member.id,
        workDate,
        kind: input.kind,
        ...times,
        createdById: context.user.id,
        updatedById: context.user.id,
      },
      update: { kind: input.kind, ...times, updatedById: context.user.id },
    });
    return { ok: true };
  });

export const clearShift = timeClockManagerProcedure
  .route({ method: "POST", path: "/time-clock/schedule/clear", summary: "Volta um dia para a jornada fixa" })
  .input(z.object({ memberId: z.string().min(1), dateKey: dateKeySchema }))
  .handler(async ({ input, context }) => {
    await prisma.timeClockShift.deleteMany({
      where: { organizationId: context.organizationId, memberId: input.memberId, workDate: dateKeyToWorkDate(input.dateKey) },
    });
    return { ok: true };
  });

export const generateMonth = timeClockManagerProcedure
  .route({ method: "POST", path: "/time-clock/schedule/generate", summary: "Gera o mês pelo padrão 5x2" })
  .input(
    z.object({
      monthKey: monthKeySchema,
      memberIds: z.array(z.string().min(1)).min(1).max(MAX_GENERATE_MEMBERS),
      startMinute: minuteSchema,
      endMinute: minuteSchema,
      breakMinutes: breakSchema,
      offWeekdays: z.array(z.number().int().min(0).max(6)).max(6),
      holidayAsOff: z.boolean(),
      replaceExisting: z.boolean(),
      fromToday: z.boolean(),
    }),
  )
  .handler(async ({ input, context, errors }) => {
    const validationError = validateWorkShift(input.startMinute, input.endMinute, input.breakMinutes);
    if (validationError) throw errors.BAD_REQUEST({ message: validationError });

    const memberIds = await findActiveMemberIds(context.organizationId, [...new Set(input.memberIds)]);
    if (memberIds.length === 0) throw errors.BAD_REQUEST({ message: "Escolha colaboradores ativos no ponto." });

    const month = monthRange(input.monthKey);
    const today = todayDateKey();
    const fromDateKey = input.fromToday && today > month.fromDateKey ? today : month.fromDateKey;
    if (fromDateKey > month.toDateKey) throw errors.BAD_REQUEST({ message: "Esse mês já passou." });

    const patternShifts = buildPatternShifts({ ...input, fromDateKey, toDateKey: month.toDateKey });
    const rows = memberIds.flatMap((memberId) =>
      patternShifts.map((shift) => ({
        organizationId: context.organizationId,
        memberId,
        workDate: dateKeyToWorkDate(shift.dateKey),
        kind: shift.kind,
        startMinute: shift.startMinute,
        endMinute: shift.endMinute,
        breakMinutes: shift.breakMinutes,
        createdById: context.user.id,
        updatedById: context.user.id,
      })),
    );
    const rangeWhere = {
      organizationId: context.organizationId,
      memberId: { in: memberIds },
      workDate: { gte: dateKeyToWorkDate(fromDateKey), lte: dateKeyToWorkDate(month.toDateKey) },
    };

    // Só escritas na transação (Regra 18). Sem "substituir", a chave única guarda os dias já feitos (RF-6, CB-5).
    // Férias marcadas nunca são trocadas pelo padrão, nem com "substituir" (spec 0197).
    const created = input.replaceExisting
      ? (await prisma.$transaction([
          prisma.timeClockShift.deleteMany({ where: { ...rangeWhere, kind: { not: "VACATION" } } }),
          prisma.timeClockShift.createMany({ data: rows, skipDuplicates: true }),
        ]))[1]
      : await prisma.timeClockShift.createMany({ data: rows, skipDuplicates: true });

    return { memberCount: memberIds.length, createdDays: created.count };
  });

export const listMySchedule = timeClockProcedure
  .route({ method: "GET", path: "/time-clock/schedule/mine", summary: "Escala dos próximos dias de quem está logado" })
  .handler(async ({ context }) => {
    const profile = await prisma.timeClockProfile.findUnique({
      where: { memberId: context.member.id },
      select: { isActive: true, timezone: true },
    });
    if (!profile?.isActive) return { days: [] };

    const fromDateKey = todayDateKey(profile.timezone || DEFAULT_TIME_ZONE);
    const toDateKey = addDaysToDateKey(fromDateKey, MY_SCHEDULE_DAYS - 1);
    const rows = await prisma.timeClockShift.findMany({
      where: {
        organizationId: context.organizationId,
        memberId: context.member.id,
        workDate: { gte: dateKeyToWorkDate(fromDateKey), lte: dateKeyToWorkDate(toDateKey) },
      },
      orderBy: { workDate: "asc" },
      select: SHIFT_SELECT,
    });
    return { days: rows.map(toScheduleShift) };
  });

export const memberHistory = timeClockManagerProcedure
  .route({ method: "GET", path: "/time-clock/history", summary: "Ficha do colaborador: últimos meses" })
  .input(z.object({ memberId: z.string().min(1) }))
  .handler(async ({ input, context, errors }) => {
    const member = await findMemberInOrganization(context.organizationId, input.memberId);
    if (!member?.timeClockProfile) throw errors.NOT_FOUND({ message: "Colaborador não encontrado no ponto desta empresa." });

    const profile = toComputeProfile(member.timeClockProfile);
    const today = todayDateKey(profile.timeZone);
    const currentMonthKey = today.slice(0, 7);
    const monthKeys = Array.from({ length: HISTORY_MONTHS }, (_, index) => shiftMonthKey(currentMonthKey, -index));
    const fromDateKey = monthRange(monthKeys[monthKeys.length - 1]).fromDateKey;
    const toDateKey = monthRange(currentMonthKey).toDateKey;

    const [rules, punches, shiftRows, vacationDateKeysByMember] = await Promise.all([
      prisma.timeClockRule.findMany({ where: { organizationId: context.organizationId, memberId: member.id } }),
      prisma.timeClockPunch.findMany({
        where: {
          organizationId: context.organizationId,
          memberId: member.id,
          voidedAt: null,
          punchedAt: toPunchSearchWindow(fromDateKey, toDateKey, profile.timeZone),
        },
        select: { id: true, punchedAt: true, dailyRateCentsSnapshot: true },
      }),
      prisma.timeClockShift.findMany({
        where: {
          organizationId: context.organizationId,
          memberId: member.id,
          workDate: { gte: dateKeyToWorkDate(fromDateKey), lte: dateKeyToWorkDate(toDateKey) },
        },
        select: SHIFT_SELECT,
      }),
      loadVacationDateKeysByMember(context.organizationId, member.id),
    ]);
    const shiftByDate = new Map<string, ScheduleShift>(shiftRows.map((row) => [toScheduleShift(row).dateKey, toScheduleShift(row)]));
    const scheduledMinutesByDate = new Map([...shiftByDate.values()].map((shift) => [shift.dateKey, shiftWorkMinutes(shift)]));
    const computeRules = rules.map(toComputeRule);

    const months = monthKeys.map((monthKey) => {
      const month = monthRange(monthKey);
      const lastCountedDay = month.toDateKey < today ? month.toDateKey : addDaysToDateKey(today, -1);
      const { days, summary } = computePeriod({
        punches,
        profile,
        rules: computeRules,
        fromDateKey: month.fromDateKey,
        toDateKey: month.toDateKey,
        scheduledMinutesByDate,
      });
      const workedDates = new Set(days.filter((day) => day.workedMinutes > 0).map((day) => day.dateKey));

      let expectedMinutes = 0;
      let offDays = 0;
      let vacationDays = 0;
      let absentDays = 0;
      for (let dateKey = month.fromDateKey; dateKey <= lastCountedDay; dateKey = addDaysToDateKey(dateKey, 1)) {
        const shift = shiftByDate.get(dateKey);
        expectedMinutes += shift ? shiftWorkMinutes(shift) : profile.weeklyMinutes[weekdayOfDateKey(dateKey)] ?? 0;
        if (shift?.kind === "OFF") offDays++;
        if (shift?.kind === "VACATION") vacationDays++;
        if (shift?.kind === "WORK" && !workedDates.has(dateKey)) absentDays++;
      }

      return {
        monthKey,
        expectedMinutes,
        workedMinutes: summary.workedMinutes,
        normalMinutes: summary.normalMinutes,
        extraMinutes: summary.extraMinutes,
        extraValueCents: summary.extraValueCents,
        daysWorked: summary.daysWorked,
        incompleteDays: summary.incompleteDays,
        offDays,
        vacationDays,
        absentDays,
      };
    });

    return {
      memberId: member.id,
      name: member.user.name,
      dailyRateCents: member.timeClockProfile.dailyRateCents,
      months,
      vacation: summarizeVacations({
        admissionDateKey: workDateToDateKeyOrNull(member.timeClockProfile.admissionDate),
        settledThroughKey: workDateToDateKeyOrNull(member.timeClockProfile.vacationsSettledThrough),
        vacationDateKeys: vacationDateKeysByMember.get(member.id) ?? [],
        todayKey: today,
      }),
    };
  });
