import { z } from "zod";
import { requiredAuthMiddleware } from "@/app/middlewares/auth";
import { base } from "@/app/middlewares/base";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import { ReminderRecurrenceType } from "@/generated/prisma/enums";
import {
  AUTOMATION_DENIAL,
  checkOrganizationAttendanceAccess,
  type AutomationAction,
} from "@/features/workflows/server/workflow-access";
import {
  loadApprovedTemplates,
  TemplateListError,
} from "@/app/router/integrations/list-whatsapp-templates";
import prisma from "@/lib/prisma";
import {
  CustomReminderError,
  deleteCustomReminder,
  listCustomReminders,
  loadCustomReminderOptions,
  saveCustomReminder,
  searchReminderLeads,
  sendReminderOccurrenceNow,
  setCustomReminderActive,
} from "@/features/reminders/server/custom-reminders";
import {
  CUSTOM_REMINDER_VARIABLES,
  MAX_CUSTOM_REMINDER_RECIPIENTS,
} from "@/features/reminders/lib/custom-reminder";

// Lembretes personalizados do FlowAstro (spec 0188). Mesma permissão da central do atendimento.

const orgProcedure = base.use(requiredAuthMiddleware).use(requireOrgMiddleware);

type ProcedureErrors = {
  NOT_FOUND: (options: { message: string }) => Error;
  FORBIDDEN: (options: { message: string }) => Error;
  BAD_REQUEST: (options: { message: string }) => Error;
};

async function assertHubAccess(
  organizationId: string,
  userId: string,
  action: AutomationAction,
  errors: ProcedureErrors,
) {
  const access = await checkOrganizationAttendanceAccess(
    organizationId,
    userId,
    action,
  );
  if (access === "not-found")
    throw errors.NOT_FOUND({ message: "Não encontrado" });
  if (access === "forbidden")
    throw errors.FORBIDDEN({ message: AUTOMATION_DENIAL[action] });
}

function toProcedureError(error: unknown, errors: ProcedureErrors): Error {
  if (error instanceof CustomReminderError) {
    return error.code === "not_found"
      ? errors.NOT_FOUND({ message: error.message })
      : errors.BAD_REQUEST({ message: error.message });
  }
  return error instanceof Error ? error : new Error(String(error));
}

const variableKeys = CUSTOM_REMINDER_VARIABLES.map(
  (variable) => variable.key,
) as [string, ...string[]];

const list = orgProcedure.handler(async ({ context, errors }) => {
  await assertHubAccess(context.org.id, context.user.id, "canView", errors);
  return { reminders: await listCustomReminders(context.org.id) };
});

const options = orgProcedure.handler(async ({ context, errors }) => {
  await assertHubAccess(context.org.id, context.user.id, "canView", errors);
  return loadCustomReminderOptions(context.org.id);
});

const searchLeads = orgProcedure
  .input(z.object({ query: z.string().max(80) }))
  .handler(async ({ context, input, errors }) => {
    await assertHubAccess(context.org.id, context.user.id, "canView", errors);
    return { leads: await searchReminderLeads(context.org.id, input.query) };
  });

/** Modelos aprovados do número escolhido; número não oficial não tem modelo. */
const templates = orgProcedure
  .input(z.object({ trackingId: z.string() }))
  .handler(async ({ context, input, errors }) => {
    await assertHubAccess(context.org.id, context.user.id, "canView", errors);
    const instance = await prisma.whatsAppInstance.findFirst({
      where: { organizationId: context.org.id, trackingId: input.trackingId },
      select: { provider: true },
    });
    if (!instance || instance.provider !== "META_CLOUD")
      return { templates: [], error: null };
    try {
      const approved = await loadApprovedTemplates({
        trackingId: input.trackingId,
        organizationId: context.org.id,
      });
      return {
        templates: approved.filter((template) => template.sendable),
        error: null,
      };
    } catch (error) {
      return {
        templates: [],
        error:
          error instanceof TemplateListError
            ? error.message
            : "Não foi possível carregar os modelos da Meta",
      };
    }
  });

const save = orgProcedure
  .input(
    z.object({
      id: z.string().optional(),
      title: z.string().trim().min(1).max(120),
      message: z.string().trim().min(1).max(4000),
      trackingId: z.string(),
      leadId: z.string().nullable(),
      recipientPhones: z
        .array(z.string().max(30))
        .min(1)
        .max(MAX_CUSTOM_REMINDER_RECIPIENTS),
      recurrenceType: z.nativeEnum(ReminderRecurrenceType),
      remindTime: z.string().regex(/^\d{2}:\d{2}$/),
      firstDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      dayOfMonth: z.number().int().min(1).max(28).nullable(),
      templateName: z.string().max(512).nullable(),
      templateLanguage: z.string().max(20).nullable(),
      templateParams: z.array(z.enum(variableKeys)).max(10),
    }),
  )
  .handler(async ({ context, input, errors }) => {
    await assertHubAccess(
      context.org.id,
      context.user.id,
      input.id ? "canEdit" : "canCreate",
      errors,
    );
    try {
      return await saveCustomReminder({
        organizationId: context.org.id,
        userId: context.user.id,
        input,
      });
    } catch (error) {
      throw toProcedureError(error, errors);
    }
  });

const setActive = orgProcedure
  .input(z.object({ reminderId: z.string(), isActive: z.boolean() }))
  .handler(async ({ context, input, errors }) => {
    await assertHubAccess(context.org.id, context.user.id, "canEdit", errors);
    try {
      await setCustomReminderActive({
        organizationId: context.org.id,
        ...input,
      });
      return { ok: true };
    } catch (error) {
      throw toProcedureError(error, errors);
    }
  });

const remove = orgProcedure
  .input(z.object({ reminderId: z.string() }))
  .handler(async ({ context, input, errors }) => {
    await assertHubAccess(context.org.id, context.user.id, "canDelete", errors);
    try {
      await deleteCustomReminder({
        organizationId: context.org.id,
        reminderId: input.reminderId,
      });
      return { ok: true };
    } catch (error) {
      throw toProcedureError(error, errors);
    }
  });

const sendNow = orgProcedure
  .input(z.object({ occurrenceId: z.string() }))
  .handler(async ({ context, input, errors }) => {
    await assertHubAccess(context.org.id, context.user.id, "canEdit", errors);
    try {
      return await sendReminderOccurrenceNow({
        organizationId: context.org.id,
        occurrenceId: input.occurrenceId,
      });
    } catch (error) {
      throw toProcedureError(error, errors);
    }
  });

export const customReminderRouter = {
  list,
  options,
  searchLeads,
  templates,
  save,
  setActive,
  remove,
  sendNow,
};
