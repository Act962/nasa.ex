import { getPositionLabel } from "@/features/company/constants";
import { DAY_KINDS, DEFAULT_TIME_ZONE, RULE_UNITS, RULE_VALUE_KINDS } from "@/features/time-clock/lib/constants";
import { parseClockToMinutes } from "@/features/time-clock/lib/zoned-time";
import {
  dateKeyToWorkDate,
  findMemberInOrganization,
  fromWeeklyMinutes,
  toWeeklyMinutes,
  workDateToDateKeyOrNull,
} from "@/features/time-clock/server/time-clock-data";
import prisma from "@/lib/prisma";
import z from "zod";
import { timeClockManagerProcedure } from "./procedure";

// Equipe do Ponto: quem participa, diária, jornada e regras de adicional (spec 0164, RF-7 a RF-9).

const MAX_DAILY_RATE_CENTS = 100_000_00;
const dateKeySchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const listTeam = timeClockManagerProcedure
  .route({ method: "GET", path: "/time-clock/team", summary: "Colaboradores, perfis e regras do ponto" })
  .handler(async ({ context }) => {
    const members = await prisma.member.findMany({
      where: { organizationId: context.organizationId },
      orderBy: { createdAt: "asc" },
      select: {
        id: true,
        role: true,
        cargo: true,
        user: { select: { name: true, image: true, email: true } },
        timeClockProfile: true,
        timeClockRules: { orderBy: { createdAt: "asc" } },
      },
    });
    return {
      members: members.map((member) => ({
        id: member.id,
        role: member.role,
        cargo: getPositionLabel(member.cargo),
        name: member.user.name,
        email: member.user.email,
        image: member.user.image,
        profile: member.timeClockProfile
          ? {
              isActive: member.timeClockProfile.isActive,
              dailyRateCents: member.timeClockProfile.dailyRateCents,
              weeklyMinutes: toWeeklyMinutes(member.timeClockProfile),
              timezone: member.timeClockProfile.timezone,
              admissionDateKey: workDateToDateKeyOrNull(member.timeClockProfile.admissionDate),
              vacationsSettledThroughKey: workDateToDateKeyOrNull(member.timeClockProfile.vacationsSettledThrough),
            }
          : null,
        rules: member.timeClockRules.map((rule) => ({
          id: rule.id,
          name: rule.name,
          dayKind: rule.dayKind,
          startMinute: rule.startMinute,
          endMinute: rule.endMinute,
          unit: rule.unit,
          valueKind: rule.valueKind,
          percentBps: rule.percentBps,
          fixedCents: rule.fixedCents,
        })),
      })),
    };
  });

export const saveProfile = timeClockManagerProcedure
  .route({ method: "POST", path: "/time-clock/profile", summary: "Salva diária e jornada de um colaborador" })
  .input(
    z.object({
      memberId: z.string().min(1),
      isActive: z.boolean(),
      dailyRateCents: z.number().int().min(0).max(MAX_DAILY_RATE_CENTS),
      weeklyMinutes: z.array(z.number().int().min(0).max(24 * 60)).length(7),
      admissionDateKey: dateKeySchema.nullish(),
      vacationsSettledThroughKey: dateKeySchema.nullish(),
    }),
  )
  .handler(async ({ input, context, errors }) => {
    const member = await findMemberInOrganization(context.organizationId, input.memberId);
    if (!member) throw errors.NOT_FOUND({ message: "Colaborador não encontrado." });

    const profileFields = {
      isActive: input.isActive,
      dailyRateCents: input.dailyRateCents,
      ...fromWeeklyMinutes(input.weeklyMinutes),
      // `undefined` mantém o que está salvo; `null` apaga (spec 0197, RF-1 e RF-2).
      ...(input.admissionDateKey !== undefined && {
        admissionDate: input.admissionDateKey ? dateKeyToWorkDate(input.admissionDateKey) : null,
      }),
      ...(input.vacationsSettledThroughKey !== undefined && {
        vacationsSettledThrough: input.vacationsSettledThroughKey ? dateKeyToWorkDate(input.vacationsSettledThroughKey) : null,
      }),
    };
    await prisma.timeClockProfile.upsert({
      where: { memberId: member.id },
      create: {
        organizationId: context.organizationId,
        memberId: member.id,
        timezone: DEFAULT_TIME_ZONE,
        ...profileFields,
      },
      update: profileFields,
    });
    return { ok: true };
  });

const ruleInputSchema = z
  .object({
    id: z.string().min(1).optional(),
    memberId: z.string().min(1),
    name: z.string().trim().min(1).max(80),
    dayKind: z.enum(DAY_KINDS),
    startClock: z.string().nullish(),
    endClock: z.string().nullish(),
    unit: z.enum(RULE_UNITS),
    valueKind: z.enum(RULE_VALUE_KINDS),
    percent: z.number().gt(0).max(1000).nullish(),
    fixedCents: z.number().int().min(0).max(MAX_DAILY_RATE_CENTS).nullish(),
    applyToCargo: z.boolean().default(false),
  })
  .superRefine((rule, ctx) => {
    if (rule.valueKind === "PERCENT_OF_DAILY" && rule.percent == null) {
      ctx.addIssue({ code: "custom", path: ["percent"], message: "Informe o percentual." });
    }
    if (rule.valueKind === "FIXED" && rule.fixedCents == null) {
      ctx.addIssue({ code: "custom", path: ["fixedCents"], message: "Informe o valor." });
    }
    if (!!rule.startClock !== !!rule.endClock) {
      ctx.addIssue({ code: "custom", path: ["endClock"], message: "Informe início e fim da faixa, ou deixe as duas vazias." });
    }
  });

export const saveRule = timeClockManagerProcedure
  .route({ method: "POST", path: "/time-clock/rules", summary: "Cria ou altera uma regra de adicional" })
  .input(ruleInputSchema)
  .handler(async ({ input, context, errors }) => {
    const member = await findMemberInOrganization(context.organizationId, input.memberId);
    if (!member) throw errors.NOT_FOUND({ message: "Colaborador não encontrado." });

    const startMinute = input.startClock ? parseClockToMinutes(input.startClock) : null;
    const endMinute = input.endClock ? parseClockToMinutes(input.endClock, true) : null;
    if ((input.startClock && startMinute == null) || (input.endClock && endMinute == null)) {
      throw errors.BAD_REQUEST({ message: "Horário inválido. Use o formato 18:00." });
    }

    const ruleFields = {
      name: input.name,
      dayKind: input.dayKind,
      startMinute,
      endMinute,
      unit: input.unit,
      valueKind: input.valueKind,
      percentBps: input.valueKind === "PERCENT_OF_DAILY" ? Math.round((input.percent ?? 0) * 100) : null,
      fixedCents: input.valueKind === "FIXED" ? (input.fixedCents ?? 0) : null,
    };

    if (input.id) {
      const updated = await prisma.timeClockRule.updateMany({
        where: { id: input.id, organizationId: context.organizationId, memberId: member.id },
        data: ruleFields,
      });
      if (updated.count === 0) throw errors.NOT_FOUND({ message: "Regra não encontrada." });
    } else {
      await prisma.timeClockRule.create({
        data: { organizationId: context.organizationId, memberId: member.id, ...ruleFields },
      });
    }

    let copiedCount = 0;
    const cargo = member.cargo?.trim();
    if (input.applyToCargo && cargo) {
      // Cópia, não herança (D-4): só para quem tem o mesmo cargo, está ativo no ponto
      // e ainda não tem uma regra com o mesmo nome.
      const sameCargoMembers = await prisma.member.findMany({
        where: {
          organizationId: context.organizationId,
          id: { not: member.id },
          cargo: { equals: cargo, mode: "insensitive" },
          timeClockProfile: { isActive: true },
          timeClockRules: { none: { name: input.name } },
        },
        select: { id: true },
      });
      if (sameCargoMembers.length > 0) {
        const copied = await prisma.timeClockRule.createMany({
          data: sameCargoMembers.map((sameCargoMember) => ({
            organizationId: context.organizationId,
            memberId: sameCargoMember.id,
            ...ruleFields,
          })),
        });
        copiedCount = copied.count;
      }
    }
    return { ok: true, copiedCount };
  });

export const deleteRule = timeClockManagerProcedure
  .route({ method: "DELETE", path: "/time-clock/rules/:id", summary: "Exclui uma regra de adicional" })
  .input(z.object({ id: z.string().min(1) }))
  .handler(async ({ input, context, errors }) => {
    const deleted = await prisma.timeClockRule.deleteMany({
      where: { id: input.id, organizationId: context.organizationId },
    });
    if (deleted.count === 0) throw errors.NOT_FOUND({ message: "Regra não encontrada." });
    return { ok: true };
  });
