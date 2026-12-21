import { inngest } from "@/inngest/client";
import prisma from "@/lib/prisma";
import { CLIENT_MESSAGE_SEND_EVENT, toEventId, type ClientMessageSendEventData } from "@/features/agenda/server/client-messages/plan";
import { deliverAppointmentMessage } from "@/features/agenda/server/client-messages/deliver";

// Mensagem ao cliente da agenda (spec 0185, D-3): uma execução por mensagem, que dorme até a hora e envia.
// Sem cron: nada acorda à toa. O id do evento leva o id do registro, então evento repetido não envia duas vezes.

// O plano do Inngest limita cada espera a 7 dias: mensagem mais distante espera em trechos.
// Passou de MAX_HOPS trechos (~1 ano), a espera segue numa execução nova, para não estourar o limite de passos.
const MAX_SLEEP_MS = 6 * 24 * 60 * 60_000;
const MAX_HOPS = 60;

export const agendaClientMessageSend = inngest.createFunction(
  {
    id: "agenda-client-message-send",
    retries: 2,
    concurrency: [{ key: "event.data.appointmentMessageId", limit: 1 }],
  },
  { event: CLIENT_MESSAGE_SEND_EVENT },
  async ({ event, step }) => {
    const { appointmentMessageId, continuation = 0 } = event.data as ClientMessageSendEventData;

    let isDue = false;
    for (let hop = 0; hop < MAX_HOPS; hop += 1) {
      const pending = await step.run(`confere-${hop}`, async () => {
        const row = await prisma.appointmentMessage.findUnique({
          where: { id: appointmentMessageId },
          select: { status: true, scheduledFor: true },
        });
        if (!row || row.status !== "SCHEDULED") return null;
        return { waitMs: row.scheduledFor.getTime() - Date.now(), scheduledFor: row.scheduledFor.toISOString() };
      });
      if (!pending) return { outcome: "ignored" };
      if (pending.waitMs <= 0) {
        isDue = true;
        break;
      }
      if (pending.waitMs > MAX_SLEEP_MS) {
        await step.sleep(`trecho-${hop}`, "6d");
        continue;
      }
      await step.sleepUntil(`aguarda-${hop}`, new Date(pending.scheduledFor));
      isDue = true;
      break;
    }

    if (!isDue) {
      const nextContinuation = continuation + 1;
      await step.sendEvent("continua-esperando", {
        id: `${toEventId(appointmentMessageId, 0)}-espera-${nextContinuation}`,
        name: CLIENT_MESSAGE_SEND_EVENT,
        data: { appointmentMessageId, continuation: nextContinuation } satisfies ClientMessageSendEventData,
      });
      return { outcome: "waiting" };
    }

    const outcome = await step.run("envia", () => deliverAppointmentMessage(appointmentMessageId));
    return { outcome };
  },
);
