import { z } from "zod";
import { requiredAuthMiddleware } from "@/app/middlewares/auth";
import { base } from "@/app/middlewares/base";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import { updateAgendaAppointmentDetails } from "@/features/agenda/server/appointment-commands";

export const meetingTypeSchema = z.enum(["ONLINE", "IN_PERSON"]);

export const setAppointmentMeetingType = base
  .use(requiredAuthMiddleware)
  .use(requireOrgMiddleware)
  .input(
    z.object({
      appointmentId: z.string().min(1),
      meetingType: meetingTypeSchema,
    }),
  )
  .handler(async ({ context, input }) => {
    const appointment = await updateAgendaAppointmentDetails({
      organizationId: context.org.id,
      actor: context.user,
      appointmentId: input.appointmentId,
      changes: { meetingType: input.meetingType },
    });
    return { appointment: { id: appointment.id, trackingId: appointment.trackingId, meetingType: input.meetingType } };
  });
