import { z } from "zod";
import { requiredAuthMiddleware } from "@/app/middlewares/auth";
import { base } from "@/app/middlewares/base";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import { setAgendaAppointmentStatus } from "@/features/agenda/server/appointment-commands";

// Confirmar ou marcar "não compareceu" (spec 0184, RF-11).
export const setAppointmentStatus = base
  .use(requiredAuthMiddleware)
  .use(requireOrgMiddleware)
  .input(
    z.object({
      appointmentId: z.string().min(1),
      status: z.enum(["CONFIRMED", "NO_SHOW"]),
    }),
  )
  .handler(async ({ context, input }) => {
    const appointment = await setAgendaAppointmentStatus({
      organizationId: context.org.id,
      actor: context.user,
      appointmentId: input.appointmentId,
      status: input.status,
    });
    return { appointment: { id: appointment.id, trackingId: appointment.trackingId, status: appointment.status } };
  });
