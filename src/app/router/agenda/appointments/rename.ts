import { z } from "zod";
import { requiredAuthMiddleware } from "@/app/middlewares/auth";
import { base } from "@/app/middlewares/base";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import { updateAgendaAppointmentDetails } from "@/features/agenda/server/appointment-commands";

export const renameAppointment = base
  .use(requiredAuthMiddleware)
  .use(requireOrgMiddleware)
  .route({
    method: "POST",
    summary: "Rename an appointment title",
    tags: ["Agenda"],
  })
  .input(
    z.object({
      appointmentId: z.string().min(1),
      title: z.string().min(1, "Título é obrigatório"),
    }),
  )
  .handler(async ({ context, input }) => {
    const appointment = await updateAgendaAppointmentDetails({
      organizationId: context.org.id,
      actor: context.user,
      appointmentId: input.appointmentId,
      changes: { title: input.title },
    });
    return { appointment: { id: appointment.id, trackingId: appointment.trackingId, title: appointment.title ?? "" } };
  });
