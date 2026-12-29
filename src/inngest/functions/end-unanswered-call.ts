import { inngest } from "@/inngest/client";
import { finishUnansweredTeamCall } from "@/features/astro-bot/lib/voice-call/call-webhook";

// Fim do toque garantido pelo servidor (spec 0202, RF-10 e RF-11): o navegador costuma encerrar antes, mas quem
// ouvia tocar pode ter fechado o Órbita. Uma execução por ligação que toca para a equipe, sem cron.

const BROWSER_GRACE_MS = 2000;

export const endUnansweredCall = inngest.createFunction(
  { id: "chat-end-unanswered-call", retries: 2, idempotency: "event.data.messageId" },
  { event: "calls/team.ringing" },
  async ({ event, step }) => {
    const { messageId, organizationId, ringUntil } = event.data as { messageId: string; organizationId: string; ringUntil: number };
    await step.sleepUntil("esperar-o-toque", new Date(ringUntil + BROWSER_GRACE_MS));
    return step.run("encerrar-toque", () => finishUnansweredTeamCall({ organizationId, messageId }));
  },
);
