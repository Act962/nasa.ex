import z from "zod";
import { requiredAuthMiddleware } from "@/app/middlewares/auth";
import { base } from "@/app/middlewares/base";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import { setAgendaAppointmentProcedures, setAgendaAppointmentRoom } from "@/features/agenda/server/appointment-room-commands";

// Sala e procedimentos de um agendamento (spec 0192, RF-17, RF-19 e RF-20).

const authed = base.use(requiredAuthMiddleware).use(requireOrgMiddleware);

const toActor = (user: { id: string; name: string; email: string }) => ({
  id: user.id,
  name: user.name,
  email: user.email,
  image: (user as { image?: string | null }).image,
});

export const setAppointmentRoom = authed
  .input(z.object({ appointmentId: z.string().min(1), roomId: z.string().min(1).nullable() }))
  .handler(async ({ input, context }) => {
    const appointment = await setAgendaAppointmentRoom({
      organizationId: context.org.id,
      actor: toActor(context.user),
      appointmentId: input.appointmentId,
      roomId: input.roomId,
    });
    return { appointment };
  });

export const setAppointmentProcedures = authed
  .input(z.object({ appointmentId: z.string().min(1), procedureTagIds: z.array(z.string().min(1)).max(20) }))
  .handler(async ({ input, context }) =>
    setAgendaAppointmentProcedures({
      organizationId: context.org.id,
      actor: toActor(context.user),
      appointmentId: input.appointmentId,
      procedureTagIds: input.procedureTagIds,
    }),
  );
