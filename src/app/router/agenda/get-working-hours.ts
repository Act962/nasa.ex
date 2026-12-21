import { z } from "zod";
import { requiredAuthMiddleware } from "@/app/middlewares/auth";
import { base } from "@/app/middlewares/base";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import { listAgendaWorkingHours } from "@/features/agenda/server/agenda-slots";

const MAX_AGENDAS = 50;
const MAX_DAYS = 7;

// Horário de atendimento de cada agenda por dia, para a grade da tela de Agenda (spec 0184, RF-3).
export const getAgendaWorkingHours = base
  .use(requiredAuthMiddleware)
  .use(requireOrgMiddleware)
  .input(
    z.object({
      agendaIds: z.array(z.string().min(1)).max(MAX_AGENDAS),
      dates: z.array(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)).min(1).max(MAX_DAYS),
    }),
  )
  .handler(async ({ context, input }) => {
    const workingHours = await listAgendaWorkingHours({
      organizationId: context.org.id,
      agendaIds: input.agendaIds,
      dates: input.dates,
    });
    return { workingHours };
  });
