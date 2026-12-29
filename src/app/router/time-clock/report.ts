import { getPositionLabel } from "@/features/company/constants";
import { computePeriod, type ComputePunch } from "@/features/time-clock/lib/compute-period";
import { DEFAULT_TIME_ZONE } from "@/features/time-clock/lib/constants";
import { monthRange } from "@/features/time-clock/lib/zoned-time";
import { shiftWorkMinutes } from "@/features/time-clock/lib/schedule";
import {
  dateKeyToWorkDate,
  FORMER_MEMBER_PROFILE,
  groupShiftsByMember,
  SHIFT_SELECT,
  toComputeProfile,
  toComputeRule,
  toLocationStatus,
  toPunchSearchWindow,
} from "@/features/time-clock/server/time-clock-data";
import prisma from "@/lib/prisma";
import z from "zod";
import { timeClockManagerProcedure } from "./procedure";

// Relatório do mês (spec 0164, RF-12): calculado na hora, sem job (RNF-4).
// Três consultas para a empresa inteira, sem N+1 (RNF-5). Dia com escala usa a jornada dela (spec 0196, D-3).

export const monthReport = timeClockManagerProcedure
  .route({ method: "GET", path: "/time-clock/report", summary: "Relatório do mês por colaborador" })
  .input(z.object({ monthKey: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/) }))
  .handler(async ({ input, context }) => {
    const { fromDateKey, toDateKey } = monthRange(input.monthKey);

    const [profiles, punches, shiftRows] = await Promise.all([
      prisma.timeClockProfile.findMany({
        where: { organizationId: context.organizationId },
        select: {
          memberId: true,
          isActive: true,
          dailyRateCents: true,
          timezone: true,
          sundayMinutes: true,
          mondayMinutes: true,
          tuesdayMinutes: true,
          wednesdayMinutes: true,
          thursdayMinutes: true,
          fridayMinutes: true,
          saturdayMinutes: true,
          member: {
            select: { cargo: true, user: { select: { name: true } }, timeClockRules: true },
          },
        },
      }),
      prisma.timeClockPunch.findMany({
        where: {
          organizationId: context.organizationId,
          voidedAt: null,
          punchedAt: toPunchSearchWindow(fromDateKey, toDateKey, DEFAULT_TIME_ZONE),
        },
        orderBy: { punchedAt: "asc" },
        select: {
          id: true,
          memberId: true,
          userId: true,
          memberName: true,
          punchedAt: true,
          dailyRateCentsSnapshot: true,
          latitude: true,
          accuracyMeters: true,
        },
      }),
      prisma.timeClockShift.findMany({
        where: {
          organizationId: context.organizationId,
          workDate: { gte: dateKeyToWorkDate(fromDateKey), lte: dateKeyToWorkDate(toDateKey) },
        },
        select: SHIFT_SELECT,
      }),
    ]);
    const shiftsByMember = groupShiftsByMember(shiftRows);

    // Quem saiu da empresa fica sem `memberId`: agrupa pelo usuário e pelo nome gravado (CA-11).
    const punchesByKey = new Map<string, typeof punches>();
    for (const punchRow of punches) {
      const groupKey = punchRow.memberId ?? `former:${punchRow.userId}`;
      const group = punchesByKey.get(groupKey) ?? [];
      group.push(punchRow);
      punchesByKey.set(groupKey, group);
    }

    const toComputePunches = (rows: typeof punches): ComputePunch[] =>
      rows.map((row) => ({ id: row.id, punchedAt: row.punchedAt, dailyRateCentsSnapshot: row.dailyRateCentsSnapshot }));

    const countLocationIssues = (rows: typeof punches) =>
      rows.filter((row) => toLocationStatus(row) !== "OK").length;

    const members = profiles
      .filter((profile) => profile.isActive || punchesByKey.has(profile.memberId))
      .map((profile) => {
        const memberPunches = punchesByKey.get(profile.memberId) ?? [];
        const result = computePeriod({
          punches: toComputePunches(memberPunches),
          profile: toComputeProfile(profile),
          rules: profile.member.timeClockRules.map(toComputeRule),
          fromDateKey,
          toDateKey,
          scheduledMinutesByDate: new Map(
            (shiftsByMember.get(profile.memberId) ?? []).map((shift) => [shift.dateKey, shiftWorkMinutes(shift)]),
          ),
        });
        return {
          key: profile.memberId,
          name: profile.member.user.name,
          cargo: getPositionLabel(profile.member.cargo),
          isFormerMember: false,
          timeZone: profile.timezone || DEFAULT_TIME_ZONE,
          dailyRateCents: profile.dailyRateCents,
          locationIssues: countLocationIssues(memberPunches),
          ...result,
        };
      });

    const formerMembers = [...punchesByKey.entries()]
      .filter(([groupKey]) => groupKey.startsWith("former:"))
      .map(([groupKey, memberPunches]) => ({
        key: groupKey,
        name: memberPunches[memberPunches.length - 1].memberName,
        cargo: null,
        isFormerMember: true,
        timeZone: FORMER_MEMBER_PROFILE.timeZone,
        dailyRateCents: 0,
        locationIssues: countLocationIssues(memberPunches),
        ...computePeriod({
          punches: toComputePunches(memberPunches),
          profile: FORMER_MEMBER_PROFILE,
          rules: [],
          fromDateKey,
          toDateKey,
        }),
      }))
      .filter((former) => former.days.length > 0);

    return {
      monthKey: input.monthKey,
      fromDateKey,
      toDateKey,
      members: [...members, ...formerMembers].sort((first, second) => first.name.localeCompare(second.name)),
    };
  });
