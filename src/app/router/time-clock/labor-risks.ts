import { getPositionLabel } from "@/features/company/constants";
import { computePeriod } from "@/features/time-clock/lib/compute-period";
import { DEFAULT_TIME_ZONE } from "@/features/time-clock/lib/constants";
import {
  findLaborRisks,
  RISK_LOOKBACK_DAYS,
  summarizeVacations,
  VACATION_DAYS_PER_PERIOD,
} from "@/features/time-clock/lib/labor-risks";
import { shiftWorkMinutes, type ScheduleShift } from "@/features/time-clock/lib/schedule";
import { addDaysToDateKey, monthRange } from "@/features/time-clock/lib/zoned-time";
import {
  dateKeyToWorkDate,
  findMemberInOrganization,
  groupShiftsByMember,
  loadVacationDateKeysByMember,
  SHIFT_SELECT,
  toComputeProfile,
  toPunchSearchWindow,
  todayDateKey,
  workDateToDateKeyOrNull,
} from "@/features/time-clock/server/time-clock-data";
import prisma from "@/lib/prisma";
import z from "zod";
import { timeClockManagerProcedure } from "./procedure";

// Riscos trabalhistas (spec 0197): calculados na hora, sem tabela de alertas (D-3) e sem Inngest (RNF-4).
// Quatro consultas para a empresa inteira (RNF-3).

const monthKeySchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);
const dateKeySchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const laborRisks = timeClockManagerProcedure
  .route({ method: "GET", path: "/time-clock/labor-risks", summary: "Riscos trabalhistas do mês" })
  .input(z.object({ monthKey: monthKeySchema }))
  .handler(async ({ input, context }) => {
    const { fromDateKey, toDateKey } = monthRange(input.monthKey);
    const lookbackFromKey = addDaysToDateKey(fromDateKey, -RISK_LOOKBACK_DAYS);
    const today = todayDateKey();

    const [profiles, punches, shiftRows, vacationDateKeysByMember] = await Promise.all([
      prisma.timeClockProfile.findMany({
        where: { organizationId: context.organizationId, isActive: true },
        select: {
          memberId: true,
          timezone: true,
          admissionDate: true,
          vacationsSettledThrough: true,
          sundayMinutes: true,
          mondayMinutes: true,
          tuesdayMinutes: true,
          wednesdayMinutes: true,
          thursdayMinutes: true,
          fridayMinutes: true,
          saturdayMinutes: true,
          member: { select: { cargo: true, user: { select: { name: true, image: true } } } },
        },
      }),
      prisma.timeClockPunch.findMany({
        where: {
          organizationId: context.organizationId,
          memberId: { not: null },
          voidedAt: null,
          punchedAt: toPunchSearchWindow(lookbackFromKey, toDateKey, DEFAULT_TIME_ZONE),
        },
        orderBy: { punchedAt: "asc" },
        select: { id: true, memberId: true, punchedAt: true, dailyRateCentsSnapshot: true },
      }),
      prisma.timeClockShift.findMany({
        where: {
          organizationId: context.organizationId,
          workDate: { gte: dateKeyToWorkDate(lookbackFromKey), lte: dateKeyToWorkDate(toDateKey) },
        },
        select: SHIFT_SELECT,
      }),
      loadVacationDateKeysByMember(context.organizationId),
    ]);

    const shiftsByMember = groupShiftsByMember(shiftRows);
    const punchesByMember = new Map<string, typeof punches>();
    for (const punchRow of punches) {
      if (!punchRow.memberId) continue;
      const memberPunches = punchesByMember.get(punchRow.memberId) ?? [];
      memberPunches.push(punchRow);
      punchesByMember.set(punchRow.memberId, memberPunches);
    }

    const members = profiles.map((profile) => {
      const shifts: ScheduleShift[] = shiftsByMember.get(profile.memberId) ?? [];
      const { days } = computePeriod({
        punches: punchesByMember.get(profile.memberId) ?? [],
        profile: toComputeProfile(profile),
        rules: [],
        fromDateKey: lookbackFromKey,
        toDateKey,
        scheduledMinutesByDate: new Map(shifts.map((shift) => [shift.dateKey, shiftWorkMinutes(shift)])),
      });
      return {
        memberId: profile.memberId,
        name: profile.member.user.name,
        image: profile.member.user.image,
        cargo: getPositionLabel(profile.member.cargo),
        admissionDateKey: workDateToDateKeyOrNull(profile.admissionDate),
        vacation: summarizeVacations({
          admissionDateKey: workDateToDateKeyOrNull(profile.admissionDate),
          settledThroughKey: workDateToDateKeyOrNull(profile.vacationsSettledThrough),
          vacationDateKeys: vacationDateKeysByMember.get(profile.memberId) ?? [],
          todayKey: today,
        }),
        risks: findLaborRisks({
          days,
          shiftByDate: new Map(shifts.map((shift) => [shift.dateKey, shift])),
          fromDateKey,
          toDateKey,
        }),
      };
    });

    return {
      monthKey: input.monthKey,
      todayKey: today,
      members: members.sort((first, second) => first.name.localeCompare(second.name)),
    };
  });

export const markVacation = timeClockManagerProcedure
  .route({ method: "POST", path: "/time-clock/schedule/vacation", summary: "Marca dias de férias na escala" })
  .input(
    z.object({
      memberId: z.string().min(1),
      fromDateKey: dateKeySchema,
      days: z.number().int().min(1).max(VACATION_DAYS_PER_PERIOD),
    }),
  )
  .handler(async ({ input, context, errors }) => {
    const member = await findMemberInOrganization(context.organizationId, input.memberId);
    if (!member?.timeClockProfile) throw errors.NOT_FOUND({ message: "Colaborador não encontrado no ponto desta empresa." });

    const vacationDateKeys = Array.from({ length: input.days }, (_, offset) => addDaysToDateKey(input.fromDateKey, offset));
    const rangeWhere = {
      organizationId: context.organizationId,
      memberId: member.id,
      workDate: {
        gte: dateKeyToWorkDate(vacationDateKeys[0]),
        lte: dateKeyToWorkDate(vacationDateKeys[vacationDateKeys.length - 1]),
      },
    };

    // Só escritas na transação (Regra 18): os dias de férias substituem o que estava neles (CB-4).
    const [replaced] = await prisma.$transaction([
      prisma.timeClockShift.deleteMany({ where: rangeWhere }),
      prisma.timeClockShift.createMany({
        data: vacationDateKeys.map((dateKey) => ({
          organizationId: context.organizationId,
          memberId: member.id,
          workDate: dateKeyToWorkDate(dateKey),
          kind: "VACATION" as const,
          startMinute: null,
          endMinute: null,
          breakMinutes: 0,
          createdById: context.user.id,
          updatedById: context.user.id,
        })),
      }),
    ]);

    return { markedDays: vacationDateKeys.length, replacedDays: replaced.count, toDateKey: vacationDateKeys[vacationDateKeys.length - 1] };
  });
