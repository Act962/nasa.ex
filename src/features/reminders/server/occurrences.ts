// Ocorrências dos lembretes personalizados (spec 0188, D-2 e D-3): uma por destinatário e por horário.
import "server-only";
import prisma from "@/lib/prisma";
import { computeNextRemindAt } from "@/lib/reminder-recurrence";
import {
  leadPhoneVariants,
  normalizeWhatsappPhoneBr,
} from "@/utils/format-phone";
import { loadMemberPhones } from "@/features/attendance-flows/server/entry-contact";
import { isPlaceholderLeadName } from "@/features/tracking-chat/lib/lead-placeholder-name";

/** Proteção contra laço: lembrete parado há anos não avança mais que isso de uma vez. */
const MAX_ADVANCE_STEPS = 400;
/** O mesmo telefone pode ser lead em vários funis da empresa. */
const MAX_LEADS_BY_PHONE = 200;

async function resolveRecipientNames(params: {
  organizationId: string;
  phones: string[];
  lead: { name: string; phone: string | null } | null;
}): Promise<Map<string, string>> {
  const names = new Map<string, string>();
  const leadPhone = normalizeWhatsappPhoneBr(params.lead?.phone);
  if (
    params.lead &&
    leadPhone &&
    !isPlaceholderLeadName(params.lead.name, leadPhone)
  )
    names.set(leadPhone, params.lead.name);

  const missing = params.phones.filter((phone) => !names.has(phone));
  if (missing.length === 0) return names;
  const [phonesByUser, members] = await Promise.all([
    loadMemberPhones({ organizationId: params.organizationId }),
    prisma.member.findMany({
      where: { organizationId: params.organizationId },
      select: { userId: true, user: { select: { name: true } } },
    }),
  ]);
  const nameByUser = new Map(
    members.map((member) => [member.userId, member.user.name]),
  );
  for (const [userId, memberPhones] of phonesByUser) {
    for (const memberPhone of memberPhones) {
      const normalized = normalizeWhatsappPhoneBr(memberPhone);
      if (normalized && missing.includes(normalized) && !names.has(normalized))
        names.set(normalized, nameByUser.get(userId) ?? "");
    }
  }

  const unnamed = missing.filter((phone) => !names.get(phone));
  if (unnamed.length === 0) return names;
  const leads = await prisma.lead.findMany({
    where: {
      tracking: { organizationId: params.organizationId },
      phone: { in: unnamed.flatMap(leadPhoneVariants) },
    },
    select: { name: true, phone: true },
    orderBy: { createdAt: "desc" },
    take: MAX_LEADS_BY_PHONE,
  });
  for (const lead of leads) {
    const normalized = normalizeWhatsappPhoneBr(lead.phone);
    if (
      normalized &&
      !names.get(normalized) &&
      !isPlaceholderLeadName(lead.name, normalized)
    )
      names.set(normalized, lead.name);
  }
  return names;
}

/** Cria as ocorrências programadas da próxima vez do lembrete. Idempotente. */
export async function scheduleReminderOccurrences(
  reminderId: string,
): Promise<number> {
  const reminder = await prisma.reminder.findUnique({
    where: { id: reminderId },
    select: {
      organizationId: true,
      isActive: true,
      nextRemindAt: true,
      recipientPhones: true,
      lead: { select: { name: true, phone: true } },
    },
  });
  if (
    !reminder?.organizationId ||
    !reminder.isActive ||
    !reminder.nextRemindAt ||
    reminder.recipientPhones.length === 0
  )
    return 0;

  const names = await resolveRecipientNames({
    organizationId: reminder.organizationId,
    phones: reminder.recipientPhones,
    lead: reminder.lead,
  });
  const { count } = await prisma.reminderOccurrence.createMany({
    data: reminder.recipientPhones.map((phone) => ({
      reminderId,
      scheduledAt: reminder.nextRemindAt as Date,
      recipientPhone: phone,
      recipientName: names.get(phone) || null,
      status: "SCHEDULED" as const,
    })),
    skipDuplicates: true,
  });
  return count;
}

/** Ocorrências que ainda não saíram não viram histórico: lembrete editado, desligado ou excluído. */
export async function removeScheduledOccurrences(
  reminderId: string,
): Promise<void> {
  await prisma.reminderOccurrence.deleteMany({
    where: { reminderId, status: "SCHEDULED" },
  });
}

/**
 * Passa o lembrete para a próxima vez, só se ele ainda estiver na vez `firedAt` (escrita otimista: o Inngest e o
 * "Enviar agora" podem chegar juntos). Pula as vezes que já passaram. `stale` = outro caminho já avançou.
 */
export async function advanceCustomReminder(
  reminderId: string,
  firedAt: Date,
): Promise<{ status: "stale" } | { status: "advanced"; next: Date | null }> {
  const reminder = await prisma.reminder.findUnique({
    where: { id: reminderId },
    select: { recurrenceType: true, dayOfMonth: true, nextRemindAt: true },
  });
  if (
    !reminder?.nextRemindAt ||
    reminder.nextRemindAt.getTime() !== firedAt.getTime()
  )
    return { status: "stale" };

  const now = Date.now();
  let next = computeNextRemindAt({
    recurrenceType: reminder.recurrenceType,
    dayOfMonth: reminder.dayOfMonth,
    nextRemindAt: firedAt,
  });
  for (
    let step = 0;
    next && next.getTime() <= now && step < MAX_ADVANCE_STEPS;
    step++
  ) {
    next = computeNextRemindAt({
      recurrenceType: reminder.recurrenceType,
      dayOfMonth: reminder.dayOfMonth,
      nextRemindAt: next,
    });
  }

  const { count } = await prisma.reminder.updateMany({
    where: { id: reminderId, nextRemindAt: firedAt },
    data: { nextRemindAt: next, isActive: next !== null },
  });
  if (count === 0) return { status: "stale" };
  if (next) await scheduleReminderOccurrences(reminderId);
  return { status: "advanced", next };
}
