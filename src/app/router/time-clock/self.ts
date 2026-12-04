import { getPositionLabel } from "@/features/company/constants";
import { DEFAULT_TIME_ZONE, DUPLICATE_PUNCH_WINDOW_SECONDS } from "@/features/time-clock/lib/constants";
import { addDaysToDateKey, localToUtc, toLocalParts } from "@/features/time-clock/lib/zoned-time";
import { PUNCH_VIEW_SELECT, toPunchView } from "@/features/time-clock/server/time-clock-data";
import prisma from "@/lib/prisma";
import z from "zod";
import { timeClockProcedure } from "./procedure";

// O próprio colaborador: situação, marcar e ver as próprias marcações (spec 0164, RF-2 a RF-5).
// Nada aqui devolve valores em dinheiro (RNF-3).

const dateKeySchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const MAX_RANGE_DAYS = 62;

async function loadOwnProfile(memberId: string) {
  return prisma.timeClockProfile.findUnique({
    where: { memberId },
    select: { isActive: true, timezone: true, dailyRateCents: true },
  });
}

export const getMe = timeClockProcedure
  .route({ method: "GET", path: "/time-clock/me", summary: "Situação do ponto de quem está logado" })
  .handler(async ({ context }) => {
    const [profile, organization] = await Promise.all([
      loadOwnProfile(context.member.id),
      prisma.organization.findUnique({ where: { id: context.organizationId }, select: { name: true } }),
    ]);
    const timeZone = profile?.timezone ?? DEFAULT_TIME_ZONE;
    const serverNow = new Date();
    const todayKey = toLocalParts(serverNow, timeZone).dateKey;
    const todayPunches = profile
      ? await prisma.timeClockPunch.findMany({
          where: {
            organizationId: context.organizationId,
            memberId: context.member.id,
            punchedAt: { gte: localToUtc(todayKey, 0, timeZone), lt: localToUtc(addDaysToDateKey(todayKey, 1), 0, timeZone) },
          },
          orderBy: { punchedAt: "asc" },
          select: PUNCH_VIEW_SELECT,
        })
      : [];

    return {
      canManage: context.canManage,
      isEnrolled: !!profile?.isActive,
      userName: context.user.name,
      organizationName: organization?.name ?? "",
      cargo: getPositionLabel(context.member.cargo),
      timeZone,
      serverNow: serverNow.toISOString(),
      todayPunches: todayPunches.map((punch) => toPunchView(punch, timeZone, false)),
    };
  });

export const punch = timeClockProcedure
  .route({ method: "POST", path: "/time-clock/punch", summary: "Marca o ponto agora" })
  .input(
    z.object({
      latitude: z.number().min(-90).max(90).nullish(),
      longitude: z.number().min(-180).max(180).nullish(),
      accuracyMeters: z.number().min(0).max(100000).nullish(),
    }),
  )
  .handler(async ({ input, context, errors }) => {
    const profile = await loadOwnProfile(context.member.id);
    if (!profile?.isActive) {
      throw errors.FORBIDDEN({ message: "Seu ponto ainda não foi liberado. Peça ao gestor para liberar." });
    }
    const hasCoordinates = input.latitude != null && input.longitude != null;

    const created = await prisma.$transaction(async (tx) => {
      // Trava por colaborador: dois toques ao mesmo tempo não viram duas marcações (CB-1).
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${`time-clock:${context.member.id}`}))::text AS locked`;
      const recentPunch = await tx.timeClockPunch.findFirst({
        where: {
          memberId: context.member.id,
          voidedAt: null,
          punchedAt: { gte: new Date(Date.now() - DUPLICATE_PUNCH_WINDOW_SECONDS * 1000) },
        },
        select: { id: true },
      });
      if (recentPunch) return null;
      return tx.timeClockPunch.create({
        data: {
          organizationId: context.organizationId,
          memberId: context.member.id,
          userId: context.user.id,
          memberName: context.user.name,
          latitude: hasCoordinates ? input.latitude : null,
          longitude: hasCoordinates ? input.longitude : null,
          accuracyMeters: hasCoordinates ? (input.accuracyMeters ?? null) : null,
          source: "APP",
          dailyRateCentsSnapshot: profile.dailyRateCents,
          createdById: context.user.id,
        },
        select: PUNCH_VIEW_SELECT,
      });
    });

    if (!created) throw errors.BAD_REQUEST({ message: "Ponto já marcado agora. Aguarde um minuto para marcar de novo." });
    return { punch: toPunchView(created, profile.timezone, false) };
  });

export const listMine = timeClockProcedure
  .route({ method: "GET", path: "/time-clock/mine", summary: "Minhas marcações no período" })
  .input(z.object({ fromDateKey: dateKeySchema, toDateKey: dateKeySchema }))
  .handler(async ({ input, context, errors }) => {
    if (input.fromDateKey > input.toDateKey || addDaysToDateKey(input.fromDateKey, MAX_RANGE_DAYS) < input.toDateKey) {
      throw errors.BAD_REQUEST({ message: "Período inválido (até 62 dias)." });
    }
    const profile = await loadOwnProfile(context.member.id);
    const timeZone = profile?.timezone ?? DEFAULT_TIME_ZONE;
    const punches = await prisma.timeClockPunch.findMany({
      where: {
        organizationId: context.organizationId,
        memberId: context.member.id,
        punchedAt: {
          gte: localToUtc(input.fromDateKey, 0, timeZone),
          lt: localToUtc(addDaysToDateKey(input.toDateKey, 1), 0, timeZone),
        },
      },
      orderBy: { punchedAt: "asc" },
      select: PUNCH_VIEW_SELECT,
    });
    return { timeZone, punches: punches.map((punchRow) => toPunchView(punchRow, timeZone, false)) };
  });
