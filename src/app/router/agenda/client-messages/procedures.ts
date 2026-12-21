import { z } from "zod";
import { requiredAuthMiddleware } from "@/app/middlewares/auth";
import { base } from "@/app/middlewares/base";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import { CLIENT_MESSAGE_KINDS, CLIENT_MESSAGE_VARIABLES, MINUTES_BEFORE_OPTIONS } from "@/features/agenda/lib/client-messages";
import {
  ClientMessageNotFoundError,
  ClientMessageNotSendableError,
  getAgendaClientMessages,
  listAppointmentMessages,
  saveAgendaClientMessage,
  sendAppointmentMessageNow,
} from "@/features/agenda/server/client-messages/queries";

// Mensagens automáticas ao cliente da agenda (spec 0185).

const MAX_TEXT_LENGTH = 1000;
const variableKeys = CLIENT_MESSAGE_VARIABLES.map((variable) => variable.key) as [string, ...string[]];
const minutesBeforeValues = MINUTES_BEFORE_OPTIONS.map((option) => option.minutes);

export const getClientMessages = base
  .use(requiredAuthMiddleware)
  .use(requireOrgMiddleware)
  .input(z.object({ agendaId: z.string().min(1) }))
  .handler(async ({ context, input, errors }) => {
    try {
      return await getAgendaClientMessages({ organizationId: context.org.id, agendaId: input.agendaId });
    } catch (error) {
      if (error instanceof ClientMessageNotFoundError) throw errors.NOT_FOUND({ message: error.message });
      throw error;
    }
  });

export const saveClientMessage = base
  .use(requiredAuthMiddleware)
  .use(requireOrgMiddleware)
  .input(
    z.object({
      agendaId: z.string().min(1),
      kind: z.enum(CLIENT_MESSAGE_KINDS),
      isEnabled: z.boolean(),
      minutesBefore: z
        .number()
        .int()
        .refine((minutes) => minutesBeforeValues.some((allowed) => allowed === minutes), "Antecedência inválida")
        .nullable(),
      text: z.string().trim().min(1, "Escreva o texto da mensagem").max(MAX_TEXT_LENGTH),
      templateName: z.string().max(200).nullable(),
      templateLanguage: z.string().max(20).nullable(),
      templateParams: z.array(z.enum(variableKeys)).max(10),
    }),
  )
  .handler(async ({ context, input, errors }) => {
    try {
      const saved = await saveAgendaClientMessage({ organizationId: context.org.id, ...input });
      return { kind: saved.kind, isEnabled: saved.isEnabled };
    } catch (error) {
      if (error instanceof ClientMessageNotFoundError) throw errors.NOT_FOUND({ message: error.message });
      throw error;
    }
  });

export const listMessages = base
  .use(requiredAuthMiddleware)
  .use(requireOrgMiddleware)
  .input(
    z.object({
      scope: z.enum(["today", "upcoming", "failed"]).optional(),
      appointmentId: z.string().min(1).optional(),
      cursor: z.string().min(1).optional(),
    }),
  )
  .handler(async ({ context, input }) => listAppointmentMessages({ organizationId: context.org.id, ...input }));

export const sendMessageNow = base
  .use(requiredAuthMiddleware)
  .use(requireOrgMiddleware)
  .input(z.object({ appointmentMessageId: z.string().min(1) }))
  .handler(async ({ context, input, errors }) => {
    try {
      return await sendAppointmentMessageNow({ organizationId: context.org.id, appointmentMessageId: input.appointmentMessageId });
    } catch (error) {
      if (error instanceof ClientMessageNotFoundError) throw errors.NOT_FOUND({ message: error.message });
      if (error instanceof ClientMessageNotSendableError) throw errors.BAD_REQUEST({ message: error.message });
      throw error;
    }
  });
