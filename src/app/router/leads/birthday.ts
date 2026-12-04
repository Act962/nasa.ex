import { requiredAuthMiddleware } from "@/app/middlewares/auth";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import { base } from "@/app/middlewares/base";
import {
  ageOnBirthday,
  birthdayDiscountUntil,
  birthdayInYearOf,
  birthdayKeysForDay,
  isValidBirthDate,
  NO_OFFERS_TAG_NAME,
  todayInSaoPaulo,
  toBirthdayKey,
} from "@/features/leads/lib/birthday";
import { loadBirthdayDiscount } from "@/features/leads/server/birthday-offer";
import prisma from "@/lib/prisma";
import z from "zod";

// Aniversário do lead (spec 0163): gravar a data e listar os aniversariantes de um período (lembrete da Agenda).

const ISO_DATE = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const MAX_RANGE_DAYS = 62;
const MAX_BIRTHDAYS = 500;

function toIsoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export const updateLeadBirthDate = base
  .use(requiredAuthMiddleware)
  .use(requireOrgMiddleware)
  .route({ method: "PATCH", summary: "Set lead birth date", tags: ["Leads"] })
  .input(z.object({ leadId: z.string(), birthDate: ISO_DATE.nullable() }))
  .handler(async ({ input, context, errors }) => {
    const lead = await prisma.lead.findFirst({
      where: {
        id: input.leadId,
        tracking: { organizationId: context.org.id, participants: { some: { userId: context.user.id } } },
      },
      select: { id: true },
    });
    if (!lead) throw errors.NOT_FOUND({ message: "Lead não encontrado" });

    if (input.birthDate && !isValidBirthDate(input.birthDate, todayInSaoPaulo())) {
      throw errors.BAD_REQUEST({ message: "Data de nascimento inválida" });
    }
    const updated = await prisma.lead.update({
      where: { id: lead.id },
      data: {
        birthDate: input.birthDate ? new Date(`${input.birthDate}T00:00:00.000Z`) : null,
        birthdayKey: input.birthDate ? toBirthdayKey(input.birthDate) : null,
      },
      select: { birthDate: true },
    });
    return { birthDate: updated.birthDate ? toIsoDate(updated.birthDate) : null };
  });

export const listLeadBirthdays = base
  .use(requiredAuthMiddleware)
  .use(requireOrgMiddleware)
  .route({ method: "GET", summary: "List lead birthdays in a date range", tags: ["Leads"] })
  .input(z.object({ from: ISO_DATE, to: ISO_DATE }))
  .handler(async ({ input, context, errors }) => {
    const days: string[] = [];
    const cursor = new Date(`${input.from}T00:00:00.000Z`);
    const end = new Date(`${input.to}T00:00:00.000Z`);
    while (cursor <= end && days.length <= MAX_RANGE_DAYS) {
      days.push(toIsoDate(cursor));
      cursor.setUTCDate(cursor.getUTCDate() + 1);
    }
    if (days.length === 0 || days.length > MAX_RANGE_DAYS) throw errors.BAD_REQUEST({ message: "Período inválido" });

    const keys = [...new Set(days.flatMap(birthdayKeysForDay))];
    const [leads, discount] = await Promise.all([
      prisma.lead.findMany({
        where: {
          birthdayKey: { in: keys },
          isArchived: false,
          tracking: { organizationId: context.org.id, participants: { some: { userId: context.user.id } } },
        },
        orderBy: { name: "asc" },
        take: MAX_BIRTHDAYS,
        select: {
          id: true,
          name: true,
          birthDate: true,
          leadTags: { where: { tag: { name: NO_OFFERS_TAG_NAME } }, select: { id: true } },
        },
      }),
      loadBirthdayDiscount(context.org.id),
    ]);

    const birthdays = leads.flatMap((lead) => {
      if (!lead.birthDate) return [];
      const birthIso = toIsoDate(lead.birthDate);
      return days
        .filter((day) => birthdayInYearOf(birthIso, day) === day)
        .map((day) => ({
          leadId: lead.id,
          name: lead.name,
          day,
          age: ageOnBirthday(birthIso, day),
          hasOptedOut: lead.leadTags.length > 0,
          discountUntil: discount ? birthdayDiscountUntil(day, discount.validDays) : null,
        }));
    });

    return { birthdays, discount };
  });
