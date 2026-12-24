import z from "zod";
import { requiredAuthMiddleware } from "@/app/middlewares/auth";
import { base } from "@/app/middlewares/base";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import {
  markAppointmentPresence,
  saveAppointmentOutcome,
  undoAppointmentPresence,
} from "@/features/agenda/server/appointment-presence-commands";

// Painel do dia e desfecho da consulta (spec 0192, RF-1 a RF-9c).

const OUTCOME_NOTE_MAX_LENGTH = 1000;

const authed = base.use(requiredAuthMiddleware).use(requireOrgMiddleware);

const toActor = (user: { id: string; name: string; email: string }) => ({
  id: user.id,
  name: user.name,
  email: user.email,
  image: (user as { image?: string | null }).image,
});

export const markPresence = authed
  .input(
    z.object({
      appointmentId: z.string().min(1),
      step: z.enum(["ARRIVED", "IN_ROOM", "IN_SERVICE"]),
      roomId: z.string().min(1).nullable().optional(),
    }),
  )
  .handler(async ({ input, context }) => {
    const appointment = await markAppointmentPresence({
      organizationId: context.org.id,
      actor: toActor(context.user),
      appointmentId: input.appointmentId,
      step: input.step,
      roomId: input.roomId,
    });
    return { appointment };
  });

export const undoPresence = authed.input(z.object({ appointmentId: z.string().min(1) })).handler(async ({ input, context }) => {
  const appointment = await undoAppointmentPresence({
    organizationId: context.org.id,
    actor: toActor(context.user),
    appointmentId: input.appointmentId,
  });
  return { appointment };
});

export const saveOutcome = authed
  .input(
    z.object({
      appointmentId: z.string().min(1),
      nextReturnAt: z.coerce.date().nullable(),
      nextReturnMode: z.enum(["ONLINE", "IN_PERSON"]).nullable(),
      nextReturnAgendaId: z.string().min(1).nullable(),
      isDischarge: z.boolean(),
      outcomeNote: z.string().max(OUTCOME_NOTE_MAX_LENGTH).nullable(),
    }),
  )
  .handler(async ({ input, context }) => {
    const { appointmentId, ...outcome } = input;
    const appointment = await saveAppointmentOutcome({
      organizationId: context.org.id,
      actor: toActor(context.user),
      appointmentId,
      outcome,
    });
    return { appointment };
  });
