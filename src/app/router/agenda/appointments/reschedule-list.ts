import z from "zod";
import { requiredAuthMiddleware } from "@/app/middlewares/auth";
import { base } from "@/app/middlewares/base";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import {
  DISMISS_REASONS,
  RESCHEDULE_PERIOD_DAYS,
  dismissRescheduleItem,
  listRescheduleItems,
} from "@/features/agenda/server/reschedule-list";

// Lista "A reagendar" e dispensa (spec 0192, RF-10 a RF-15).

const authed = base.use(requiredAuthMiddleware).use(requireOrgMiddleware);

const periodSchema = z.union(RESCHEDULE_PERIOD_DAYS.map((days) => z.literal(days)) as [z.ZodLiteral<7>, z.ZodLiteral<30>, z.ZodLiteral<60>, z.ZodLiteral<90>]);

export const listToReschedule = authed.input(z.object({ periodDays: periodSchema.default(30) })).handler(async ({ input, context }) => {
  const items = await listRescheduleItems(context.org.id, input.periodDays);
  return { items };
});

export const dismissReschedule = authed
  .input(z.object({ appointmentId: z.string().min(1), reason: z.enum(DISMISS_REASONS) }))
  .handler(async ({ input, context }) => {
    await dismissRescheduleItem(context.org.id, input.appointmentId, input.reason);
    return { appointmentId: input.appointmentId };
  });
