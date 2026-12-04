import { DEFAULT_TIME_ZONE } from "@/features/time-clock/lib/constants";
import { addDaysToDateKey, localToUtc, parseClockToMinutes } from "@/features/time-clock/lib/zoned-time";
import {
  findMemberInOrganization,
  PUNCH_VIEW_SELECT,
  toPunchView,
} from "@/features/time-clock/server/time-clock-data";
import prisma from "@/lib/prisma";
import z from "zod";
import { timeClockManagerProcedure } from "./procedure";

// Marcações de um colaborador e correção pelo gestor. A marcação original nunca é
// alterada: anular grava quem, quando e por quê; incluir cria uma marcação MANUAL (D-7).

const dateKeySchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const reasonSchema = z.string().trim().min(3, "Escreva o motivo.").max(300);
const MAX_RANGE_DAYS = 62;

export const listMemberPunches = timeClockManagerProcedure
  .route({ method: "GET", path: "/time-clock/members/:memberId/punches", summary: "Marcações de um colaborador" })
  .input(z.object({ memberId: z.string().min(1), fromDateKey: dateKeySchema, toDateKey: dateKeySchema }))
  .handler(async ({ input, context, errors }) => {
    if (input.fromDateKey > input.toDateKey || addDaysToDateKey(input.fromDateKey, MAX_RANGE_DAYS) < input.toDateKey) {
      throw errors.BAD_REQUEST({ message: "Período inválido (até 62 dias)." });
    }
    const member = await findMemberInOrganization(context.organizationId, input.memberId);
    if (!member) throw errors.NOT_FOUND({ message: "Colaborador não encontrado." });
    const timeZone = member.timeClockProfile?.timezone ?? DEFAULT_TIME_ZONE;

    const punches = await prisma.timeClockPunch.findMany({
      where: {
        organizationId: context.organizationId,
        memberId: member.id,
        punchedAt: {
          gte: localToUtc(input.fromDateKey, 0, timeZone),
          lt: localToUtc(addDaysToDateKey(input.toDateKey, 1), 0, timeZone),
        },
      },
      orderBy: { punchedAt: "asc" },
      select: PUNCH_VIEW_SELECT,
    });
    return {
      memberName: member.user.name,
      timeZone,
      punches: punches.map((punchRow) => toPunchView(punchRow, timeZone, true)),
    };
  });

export const addManualPunch = timeClockManagerProcedure
  .route({ method: "POST", path: "/time-clock/punches/manual", summary: "Inclui marcação esquecida" })
  .input(z.object({ memberId: z.string().min(1), dateKey: dateKeySchema, clock: z.string(), reason: reasonSchema }))
  .handler(async ({ input, context, errors }) => {
    const member = await findMemberInOrganization(context.organizationId, input.memberId);
    if (!member?.timeClockProfile) throw errors.NOT_FOUND({ message: "Colaborador sem ponto configurado." });

    const minuteOfDay = parseClockToMinutes(input.clock);
    if (minuteOfDay == null) throw errors.BAD_REQUEST({ message: "Horário inválido. Use o formato 08:00." });
    const punchedAt = localToUtc(input.dateKey, minuteOfDay, member.timeClockProfile.timezone);
    if (punchedAt.getTime() > Date.now()) {
      throw errors.BAD_REQUEST({ message: "Não dá para incluir marcação no futuro." });
    }

    const created = await prisma.timeClockPunch.create({
      data: {
        organizationId: context.organizationId,
        memberId: member.id,
        userId: member.userId,
        memberName: member.user.name,
        punchedAt,
        source: "MANUAL",
        dailyRateCentsSnapshot: member.timeClockProfile.dailyRateCents,
        note: input.reason,
        createdById: context.user.id,
      },
      select: PUNCH_VIEW_SELECT,
    });
    return { punch: toPunchView(created, member.timeClockProfile.timezone, true) };
  });

export const voidPunch = timeClockManagerProcedure
  .route({ method: "POST", path: "/time-clock/punches/:id/void", summary: "Anula uma marcação com motivo" })
  .input(z.object({ id: z.string().min(1), reason: reasonSchema }))
  .handler(async ({ input, context, errors }) => {
    const voided = await prisma.timeClockPunch.updateMany({
      where: { id: input.id, organizationId: context.organizationId, voidedAt: null },
      data: { voidedAt: new Date(), voidedById: context.user.id, voidReason: input.reason },
    });
    if (voided.count === 0) throw errors.NOT_FOUND({ message: "Marcação não encontrada ou já anulada." });
    return { ok: true };
  });
