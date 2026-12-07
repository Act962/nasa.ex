import { requiredAuthMiddleware } from "@/app/middlewares/auth";
import { base } from "@/app/middlewares/base";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import z from "zod";
import { setAgendaDateBlocked } from "@/features/agenda/server/agenda-date-commands";

export const toggleDateOverride = base
  .use(requiredAuthMiddleware)
  .use(requireOrgMiddleware)
  .route({
    method: "PATCH",
    summary: "Toggle blocked status for a specific date",
    tags: ["Agenda", "DateOverride"],
  })
  .input(
    z.object({
      agendaId: z.string().min(1),
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data deve ser YYYY-MM-DD"),
      isBlocked: z.boolean(),
    }),
  )
  .handler(async ({ input, context }) => {
    const { dateOverride } = await setAgendaDateBlocked({ organizationId: context.org.id, actor: context.user, ...input });
    return { dateOverride };
  });
