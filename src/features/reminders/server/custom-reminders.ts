// Comandos e consultas dos lembretes personalizados do FlowAstro (spec 0188). Tudo filtrado pela empresa.
import "server-only";
import prisma from "@/lib/prisma";
import { inngest } from "@/inngest/client";
import type { ReminderRecurrenceType } from "@/generated/prisma/enums";
import {
  buildFirstRemindAt,
  computeNextRemindAt,
} from "@/lib/reminder-recurrence";
import { normalizeWhatsappPhoneBr } from "@/utils/format-phone";
import { loadMemberPhones } from "@/features/attendance-flows/server/entry-contact";
import { MAX_CUSTOM_REMINDER_RECIPIENTS } from "@/features/reminders/lib/custom-reminder";
import {
  advanceCustomReminder,
  removeScheduledOccurrences,
  scheduleReminderOccurrences,
} from "./occurrences";
import {
  deliverReminderOccurrence,
  type ReminderDeliveryResult,
} from "./deliver";

export class CustomReminderError extends Error {
  constructor(
    message: string,
    readonly code: "not_found" | "invalid",
  ) {
    super(message);
  }
}

const MAX_REMINDERS_LISTED = 200;
/** Proteção contra laço ao religar um lembrete parado há muito tempo. */
const MAX_ROLL_FORWARD_STEPS = 400;
const OVERDUE_AFTER_MS = 10 * 60 * 1000;
/** Envio que ficou "Enviando" mais que isso travou no meio: pode ser tentado de novo. */
const STUCK_SENDING_MS = 10 * 60 * 1000;

const customReminderWhere = (organizationId: string) => ({
  organizationId,
  NOT: { recipientPhones: { isEmpty: true } },
});

export async function listCustomReminders(organizationId: string) {
  const reminders = await prisma.reminder.findMany({
    where: customReminderWhere(organizationId),
    orderBy: [
      { isActive: "desc" },
      { nextRemindAt: "asc" },
      { updatedAt: "desc" },
    ],
    take: MAX_REMINDERS_LISTED,
    select: {
      id: true,
      title: true,
      message: true,
      isActive: true,
      recurrenceType: true,
      remindTime: true,
      dayOfMonth: true,
      nextRemindAt: true,
      recipientPhones: true,
      leadId: true,
      trackingId: true,
      templateName: true,
      templateLanguage: true,
      templateParams: true,
      lead: { select: { name: true } },
      tracking: {
        select: {
          name: true,
          whatsappInstance: { select: { provider: true, status: true } },
        },
      },
      occurrences: {
        where: { recipientPhone: { not: null } },
        orderBy: [{ scheduledAt: "desc" }, { updatedAt: "desc" }],
        take: 12,
        select: {
          id: true,
          status: true,
          scheduledAt: true,
          sentAt: true,
          readAt: true,
          deliveredAt: true,
          reason: true,
          recipientPhone: true,
          recipientName: true,
          updatedAt: true,
        },
      },
    },
  });
  const now = Date.now();
  return reminders.map((reminder) => {
    const pending = reminder.occurrences.filter(
      (occurrence) => occurrence.status === "SCHEDULED",
    );
    const done = reminder.occurrences.filter(
      (occurrence) =>
        occurrence.status !== "SCHEDULED" && occurrence.status !== "SENDING",
    );
    const lastTime = done[0]?.scheduledAt.getTime();
    const lastRound = lastTime
      ? done.filter(
          (occurrence) => occurrence.scheduledAt.getTime() === lastTime,
        )
      : [];
    const problems = reminder.occurrences.filter(
      (occurrence) =>
        occurrence.status === "FAILED" ||
        (reminder.isActive &&
          occurrence.status === "SCHEDULED" &&
          occurrence.scheduledAt.getTime() < now - OVERDUE_AFTER_MS) ||
        (occurrence.status === "SENDING" &&
          occurrence.updatedAt.getTime() < now - STUCK_SENDING_MS),
    );
    const instance = reminder.tracking?.whatsappInstance;
    return {
      id: reminder.id,
      title: reminder.title ?? "Lembrete",
      message: reminder.message,
      isActive: reminder.isActive,
      recurrenceType: reminder.recurrenceType,
      remindTime: reminder.remindTime,
      dayOfMonth: reminder.dayOfMonth,
      nextRemindAt: reminder.nextRemindAt,
      recipientPhones: reminder.recipientPhones,
      leadId: reminder.leadId,
      leadName: reminder.lead?.name ?? null,
      trackingId: reminder.trackingId,
      trackingName: reminder.tracking?.name ?? null,
      isOfficialNumber: instance?.provider === "META_CLOUD",
      isNumberConnected: instance?.status === "CONNECTED",
      templateName: reminder.templateName,
      templateLanguage: reminder.templateLanguage,
      templateParams: reminder.templateParams,
      lastRound: lastRound.map((occurrence) => ({
        id: occurrence.id,
        status: occurrence.status,
        at: occurrence.sentAt ?? occurrence.scheduledAt,
        reason: occurrence.reason,
        recipientName: occurrence.recipientName,
      })),
      problems: problems.map((occurrence) => ({
        id: occurrence.id,
        status: occurrence.status,
        scheduledAt: occurrence.scheduledAt,
        reason: occurrence.reason,
        recipientName: occurrence.recipientName,
        recipientPhone: occurrence.recipientPhone,
      })),
      pendingCount: pending.length,
    };
  });
}

/** Números e pessoas da equipe que o formulário oferece. */
export async function loadCustomReminderOptions(organizationId: string) {
  const [instances, phonesByUser, members] = await Promise.all([
    prisma.whatsAppInstance.findMany({
      where: { organizationId },
      orderBy: { createdAt: "asc" },
      select: {
        trackingId: true,
        provider: true,
        status: true,
        phoneNumber: true,
        tracking: { select: { name: true } },
      },
    }),
    loadMemberPhones({ organizationId }),
    prisma.member.findMany({
      where: { organizationId },
      select: { userId: true, user: { select: { name: true } } },
    }),
  ]);
  const team = members
    .map((member) => ({
      userId: member.userId,
      name: member.user.name,
      phone: phonesByUser.get(member.userId)?.[0] ?? null,
    }))
    .filter(
      (member): member is { userId: string; name: string; phone: string } =>
        Boolean(member.phone),
    )
    .sort((first, second) => first.name.localeCompare(second.name, "pt-BR"));
  return {
    numbers: instances.map((instance) => ({
      trackingId: instance.trackingId,
      name: instance.tracking.name,
      phone: instance.phoneNumber,
      isOfficial: instance.provider === "META_CLOUD",
      isConnected: instance.status === "CONNECTED",
    })),
    team,
  };
}

export async function searchReminderLeads(
  organizationId: string,
  query: string,
) {
  const term = query.trim();
  return prisma.lead.findMany({
    where: {
      tracking: { organizationId },
      phone: { not: null },
      ...(term
        ? {
            OR: [
              { name: { contains: term, mode: "insensitive" } },
              { phone: { contains: term.replace(/\D/g, "") || term } },
            ],
          }
        : {}),
    },
    orderBy: { updatedAt: "desc" },
    take: 10,
    select: { id: true, name: true, phone: true },
  });
}

export interface SaveCustomReminderInput {
  id?: string;
  title: string;
  message: string;
  trackingId: string;
  leadId: string | null;
  recipientPhones: string[];
  recurrenceType: ReminderRecurrenceType;
  remindTime: string;
  /** "YYYY-MM-DD" da primeira vez, em Brasília. */
  firstDate: string;
  dayOfMonth: number | null;
  templateName: string | null;
  templateLanguage: string | null;
  templateParams: string[];
}

// O lembrete já está salvo quando o Inngest é avisado: se o aviso falhar, o envio aparece como atrasado, com "Enviar agora".
async function notifyInngest(reminderId: string): Promise<void> {
  await inngest
    .send({ name: "reminder/created", data: { reminderId } })
    .catch((error: unknown) =>
      console.error("[lembretes] aviso ao Inngest falhou", { reminderId, error }),
    );
}

export async function saveCustomReminder(params: {
  organizationId: string;
  userId: string;
  input: SaveCustomReminderInput;
}) {
  const { organizationId, input } = params;
  const phones = [
    ...new Set(
      input.recipientPhones
        .map((phone) => normalizeWhatsappPhoneBr(phone))
        .filter((phone): phone is string => Boolean(phone)),
    ),
  ];
  if (phones.length === 0)
    throw new CustomReminderError(
      "Informe ao menos um telefone válido",
      "invalid",
    );
  if (phones.length > MAX_CUSTOM_REMINDER_RECIPIENTS) {
    throw new CustomReminderError(
      `No máximo ${MAX_CUSTOM_REMINDER_RECIPIENTS} destinatários por lembrete`,
      "invalid",
    );
  }

  const instance = await prisma.whatsAppInstance.findFirst({
    where: { organizationId, trackingId: input.trackingId },
    select: { provider: true },
  });
  if (!instance)
    throw new CustomReminderError("Número não encontrado", "invalid");
  if (input.leadId) {
    const lead = await prisma.lead.findFirst({
      where: { id: input.leadId, tracking: { organizationId } },
      select: { id: true },
    });
    if (!lead)
      throw new CustomReminderError("Cliente não encontrado", "invalid");
  }
  if (input.id) {
    const existing = await prisma.reminder.findFirst({
      where: { id: input.id, ...customReminderWhere(organizationId) },
      select: { id: true },
    });
    if (!existing)
      throw new CustomReminderError("Lembrete não encontrado", "not_found");
  }

  // Mensal guarda o dia da primeira data: sem ele, a repetição a partir do dia 29 a 31 escorrega de mês em mês.
  const monthlyDay =
    input.recurrenceType === "MONTHLY"
      ? (input.dayOfMonth ?? Number(input.firstDate.slice(8, 10)))
      : null;
  const nextRemindAt = buildFirstRemindAt(
    input.remindTime,
    `${input.firstDate}T15:00:00.000Z`,
  );
  if (nextRemindAt.getTime() <= Date.now())
    throw new CustomReminderError(
      "Escolha uma data e hora no futuro",
      "invalid",
    );

  const isOfficial = instance.provider === "META_CLOUD";
  const data = {
    title: input.title.trim(),
    message: input.message,
    trackingId: input.trackingId,
    leadId: input.leadId,
    recipientPhones: phones,
    notifyPhone: phones[0],
    recurrenceType: input.recurrenceType,
    remindTime: input.remindTime,
    dayOfMonth: monthlyDay,
    nextRemindAt,
    isActive: true,
    templateName: isOfficial ? input.templateName : null,
    templateLanguage: isOfficial ? input.templateLanguage : null,
    templateParams: isOfficial ? input.templateParams : [],
  };

  const reminder = input.id
    ? await prisma.reminder.update({
        where: { id: input.id },
        data,
        select: { id: true },
      })
    : await prisma.reminder.create({
        data: { ...data, organizationId, createdByUserId: params.userId },
        select: { id: true },
      });
  if (input.id) await removeScheduledOccurrences(reminder.id);
  await scheduleReminderOccurrences(reminder.id);
  await notifyInngest(reminder.id);
  return reminder;
}

export async function setCustomReminderActive(params: {
  organizationId: string;
  reminderId: string;
  isActive: boolean;
}) {
  const reminder = await prisma.reminder.findFirst({
    where: {
      id: params.reminderId,
      ...customReminderWhere(params.organizationId),
    },
    select: {
      id: true,
      nextRemindAt: true,
      recurrenceType: true,
      dayOfMonth: true,
    },
  });
  if (!reminder)
    throw new CustomReminderError("Lembrete não encontrado", "not_found");

  if (!params.isActive) {
    await prisma.reminder.update({
      where: { id: reminder.id },
      data: { isActive: false },
    });
    await removeScheduledOccurrences(reminder.id);
    return;
  }
  // Repetição religada depois da hora: segue para a próxima vez no futuro. Lembrete de uma vez só, não.
  let nextRemindAt = reminder.nextRemindAt;
  for (
    let step = 0;
    nextRemindAt &&
    nextRemindAt.getTime() <= Date.now() &&
    step < MAX_ROLL_FORWARD_STEPS;
    step++
  ) {
    nextRemindAt = computeNextRemindAt({
      recurrenceType: reminder.recurrenceType,
      dayOfMonth: reminder.dayOfMonth,
      nextRemindAt,
    });
  }
  if (!nextRemindAt || nextRemindAt.getTime() <= Date.now()) {
    throw new CustomReminderError(
      "A data deste lembrete já passou. Edite e escolha uma nova data.",
      "invalid",
    );
  }
  await prisma.reminder.update({
    where: { id: reminder.id },
    data: { isActive: true, nextRemindAt },
  });
  await scheduleReminderOccurrences(reminder.id);
  await notifyInngest(reminder.id);
}

export async function deleteCustomReminder(params: {
  organizationId: string;
  reminderId: string;
}) {
  const { count } = await prisma.reminder.deleteMany({
    where: {
      id: params.reminderId,
      ...customReminderWhere(params.organizationId),
    },
  });
  if (count === 0)
    throw new CustomReminderError("Lembrete não encontrado", "not_found");
}

/**
 * "Enviar agora" de uma ocorrência (spec 0188, RF-2): sai direto, sem esperar o Inngest. Se era a vez atual do
 * lembrete e ela já passou, o lembrete avança e a próxima vez é programada (o evento do Inngest pode ter se perdido).
 */
export async function sendReminderOccurrenceNow(params: {
  organizationId: string;
  occurrenceId: string;
}): Promise<ReminderDeliveryResult> {
  const occurrence = await prisma.reminderOccurrence.findFirst({
    where: {
      id: params.occurrenceId,
      recipientPhone: { not: null },
      reminder: { organizationId: params.organizationId },
    },
    select: {
      id: true,
      reminderId: true,
      scheduledAt: true,
      status: true,
      updatedAt: true,
    },
  });
  if (!occurrence)
    throw new CustomReminderError("Mensagem não encontrada", "not_found");

  const isStuck =
    occurrence.status === "SENDING" &&
    occurrence.updatedAt.getTime() < Date.now() - STUCK_SENDING_MS;
  if (occurrence.status === "FAILED" || isStuck) {
    await prisma.reminderOccurrence.updateMany({
      where: { id: occurrence.id, status: occurrence.status },
      data: { status: "SCHEDULED", reason: null },
    });
  }
  const result = await deliverReminderOccurrence(occurrence.id);

  if (occurrence.scheduledAt.getTime() <= Date.now()) {
    const remaining = await prisma.reminderOccurrence.count({
      where: {
        reminderId: occurrence.reminderId,
        scheduledAt: occurrence.scheduledAt,
        status: { in: ["SCHEDULED", "SENDING"] },
      },
    });
    if (remaining === 0) {
      const advance = await advanceCustomReminder(
        occurrence.reminderId,
        occurrence.scheduledAt,
      );
      if (advance.status === "advanced" && advance.next)
        await notifyInngest(occurrence.reminderId);
    }
  }
  return result;
}
