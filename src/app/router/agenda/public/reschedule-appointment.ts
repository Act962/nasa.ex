import { base } from "@/app/middlewares/base";
import prisma from "@/lib/prisma";
import { z } from "zod";
import dayjs from "dayjs";
import utc from "dayjs/plugin/utc";
import timezone from "dayjs/plugin/timezone";
import { recordAppointmentChange } from "@/features/org-defaults/lib/attendance/appointment";
import { reschedulePatientAppointment } from "@/features/agenda/server/appointment-room-commands";

dayjs.extend(utc);
dayjs.extend(timezone);

/** Rota pública — sem autenticação. Permite que o lead reagende seu próprio compromisso. */
export const reschedulePublicAppointment = base
  .route({ method: "POST", summary: "Reschedule appointment (public)", tags: ["Agenda"] })
  .input(
    z.object({
      appointmentId: z.string(),
      date: z.string(), // YYYY-MM-DD
      time: z.string(), // HH:mm
      timeZone: z.string().optional(),
    }),
  )
  .handler(async ({ input, errors }) => {
    const appointment = await prisma.appointment.findUnique({
      where: { id: input.appointmentId },
      include: { agenda: { select: { id: true, slotDuration: true } } },
    });

    if (!appointment) throw errors.NOT_FOUND({ message: "Agendamento não encontrado" });
    if (appointment.status === "CANCELLED")
      throw errors.BAD_REQUEST({ message: "Agendamento cancelado não pode ser reagendado" });

    const startsAt = (dayjs as any).tz(
      `${input.date} ${input.time}`,
      input.timeZone || "America/Sao_Paulo",
    );
    const endsAt = startsAt.add(appointment.agenda.slotDuration, "minute");

    const updated = await reschedulePatientAppointment({
      appointmentId: input.appointmentId,
      startsAt: startsAt.toDate(),
      endsAt: endsAt.toDate(),
      status: "CONFIRMED",
    });
    if (!updated) throw errors.BAD_REQUEST({ message: "Este horário já está ocupado." });

    await recordAppointmentChange({
      appointmentId: input.appointmentId,
      change: "rescheduled",
      previousStartsAt: appointment.startsAt,
    }).catch((error: unknown) => console.warn("[agenda.publicReschedule] atendimento do agendamento falhou", error));

    return { appointment: updated };
  });
