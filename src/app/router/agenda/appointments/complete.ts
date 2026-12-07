import { requiredAuthMiddleware } from "@/app/middlewares/auth";
import { base } from "@/app/middlewares/base";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import { z } from "zod";
import { completeAgendaAppointment } from "@/features/agenda/server/appointment-commands";

export const completeAppointment = base
  .use(requiredAuthMiddleware)
  .use(requireOrgMiddleware)
  .input(
    z.object({
      appointmentId: z.string().min(1, "Appointment ID is required"),
    }),
  )
  .handler(async ({ input, context }) => {
    const appointment = await completeAgendaAppointment({ organizationId: context.org.id, actor: context.user, appointmentId: input.appointmentId });
    return { appointment };
  });
