import "server-only";

import { inngest } from "@/inngest/client";
import { moveIntoBusinessHours } from "@/features/payment/server/dunning/schedule";
import { dispatchDueDunningNotices } from "@/features/payment/server/dunning/sweep";

// Varredura diária da régua (spec 0115, D-9): 1 execução por dia útil às 9h, o horário em que os avisos
// sempre saíram. Em feriado não faz nada; a varredura seguinte recupera os avisos do dia.
export const paymentDunningDailySweep = inngest.createFunction(
  { id: "payment-dunning-daily-sweep", retries: 2 },
  { cron: "TZ=America/Sao_Paulo 0 9 * * 1-6" },
  async ({ step, logger }) => {
    const result = await step.run("dispatch-due-notices", async () => {
      const now = new Date();
      if (moveIntoBusinessHours(now).getTime() !== now.getTime()) return { queued: 0, skipped: "holiday" };
      return dispatchDueDunningNotices({ now });
    });
    logger.info("[payment-dunning-daily-sweep] concluído", result);
    return result;
  },
);
