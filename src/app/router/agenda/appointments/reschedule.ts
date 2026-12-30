import { requiredAuthMiddleware } from "@/app/middlewares/auth";
import { base } from "@/app/middlewares/base";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import z from "zod";
import { rescheduleAgendaAppointment } from "@/features/agenda/server/appointment-commands";

export const rescheduleAppointment = base
  .use(requiredAuthMiddleware)
  .use(requireOrgMiddleware)
  .route({
    method: "POST",
    summary: "Reschedule an appointment via drag and drop",
    tags: ["Agenda"],
  })
  .input(
    z.object({
      appointmentId: z.string().min(1),
      startsAt: z.string().min(1), // ISO string
      endsAt: z.string().min(1),   // ISO string
      /** Sala de destino (visão por sala): ausente mantém a atual, nulo tira. */
      roomId: z.string().min(1).nullable().optional(),
      /** Agenda de destino (troca de profissional): ausente mantém a atual. */
      agendaId: z.string().min(1).optional(),
    }),
  )
  .handler(async ({ input, context }) => {
    const appointment = await rescheduleAgendaAppointment({
      organizationId: context.org.id,
      actor: {
        id: context.user.id,
        name: context.user.name,
        email: context.user.email,
        image: (context.user as { image?: string | null }).image,
      },
      appointmentId: input.appointmentId,
      startsAt: new Date(input.startsAt),
      endsAt: new Date(input.endsAt),
      roomId: input.roomId,
      agendaId: input.agendaId,
    });
    return { appointment };
  });
