import "server-only";

import { inngest } from "@/inngest/client";
import { isNationalHoliday } from "@/features/public-calendar/utils/holidays";

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Quando o aviso de um passo da régua sai: vencimento + dias do passo, às 9h (ou no próximo horário
 * permitido). Quem dispara é a varredura diária (`sweep.ts`), não um evento marcado com antecedência.
 */
export function noticeFireAt(dueDate: Date, daysOffset: number): Date {
  return moveIntoBusinessHours(new Date(dueDate.getTime() + daysOffset * DAY_MS));
}

const BRAZIL_UTC_OFFSET_HOURS = 3;
const FIRST_BUSINESS_HOUR = 8;
const LAST_BUSINESS_HOUR = 20;
const LAST_SATURDAY_HOUR = 12;
const DEFAULT_SEND_HOUR = 9;
const SUNDAY = 0;
const SATURDAY = 6;

function lastSendHourOf(brazilClock: Date): number {
  const weekday = brazilClock.getUTCDay();
  if (weekday === SUNDAY || isNationalHoliday(brazilClock.toISOString().slice(0, 10))) return FIRST_BUSINESS_HOUR;
  return weekday === SATURDAY ? LAST_SATURDAY_HOUR : LAST_BUSINESS_HOUR;
}

/**
 * Aviso ao cliente só de segunda a sexta entre 8h e 20h e no sábado até 12h (Brasília); nunca
 * em domingo nem feriado nacional. Fora disso, às 9h do próximo dia que pode (spec 0115, RNF-3).
 */
export function moveIntoBusinessHours(fireAt: Date): Date {
  const offsetMs = BRAZIL_UTC_OFFSET_HOURS * 60 * 60 * 1000;
  // Relógio de Brasília lido pelos getters UTC.
  const brazilClock = new Date(fireAt.getTime() - offsetMs);
  const brazilHour = brazilClock.getUTCHours();
  if (brazilHour >= FIRST_BUSINESS_HOUR && brazilHour < lastSendHourOf(brazilClock)) return fireAt;

  if (brazilHour >= FIRST_BUSINESS_HOUR) brazilClock.setUTCDate(brazilClock.getUTCDate() + 1);
  brazilClock.setUTCHours(DEFAULT_SEND_HOUR, 0, 0, 0);
  // Domingo e feriado não têm horário: pula até o próximo dia que tem (ex.: sábado à tarde → segunda).
  while (lastSendHourOf(brazilClock) <= DEFAULT_SEND_HOUR) {
    brazilClock.setUTCDate(brazilClock.getUTCDate() + 1);
  }
  return new Date(brazilClock.getTime() + offsetMs);
}

/** Mensagem de "fora do horário" com quando abre de novo; `null` dentro do horário. */
export function describeSendWindowProblem(now: Date): string | null {
  const sendWindowOpensAt = moveIntoBusinessHours(now);
  if (sendWindowOpensAt.getTime() === now.getTime()) return null;
  const opensAtLabel = sendWindowOpensAt.toLocaleString("pt-BR", {
    timeZone: "America/Sao_Paulo",
    weekday: "long",
    hour: "2-digit",
    minute: "2-digit",
  });
  return `Fora do horário de cobrança (seg. a sex. das 8h às 20h, sáb. até 12h). Pode enviar a partir de ${opensAtLabel}.`;
}

/**
 * Agenda 1 evento de reminder pra um PaymentApprovalRequest pendente.
 * Re-agendado automaticamente pelo próprio handler se ainda pendente após
 * o disparo (cadeia event → handler → check → re-agenda).
 *
 * Idempotência: ID derivado de (requestId, retryCount). Mesmo se chamado
 * de novo na mesma "rodada", Inngest deduplica.
 */
export async function scheduleApprovalReminder(opts: {
  requestId:       string;
  organizationId:  string;
  delayHours:      number;
  retryCount?:     number;
}) {
  const fireAtMs = Date.now() + opts.delayHours * 60 * 60 * 1000;
  const retry = opts.retryCount ?? 0;

  await inngest.send({
    name: "payment/approval.reminder",
    id:   `approval-reminder-${opts.requestId}-${retry}`,
    data: {
      requestId:      opts.requestId,
      organizationId: opts.organizationId,
      retryCount:     retry,
    },
    ts: fireAtMs,
  });

  return { scheduledFor: fireAtMs };
}
